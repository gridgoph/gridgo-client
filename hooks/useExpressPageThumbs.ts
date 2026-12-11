import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import * as api from "@/lib/api";
import { pagePreviewFailure } from "@/lib/artworkPreview";
import type { ExpressPreviewFile } from "@/lib/api";
import { pageImageSource, type PageImageSource } from "@/lib/expressPreview";
import {
  dropCachedThumb,
  readCachedThumb,
  requestedThumbSources,
  THUMB_BUSY_RETRIES,
  THUMB_CONCURRENCY,
  thumbCacheKey,
  writeCachedThumb,
} from "@/lib/expressPageThumbs";
import { photoLinkIsStale } from "@/lib/photoLinks";

export type ThumbView =
  | { kind: "none"; uri: null; cacheKey: null }
  | { kind: "loading"; uri: null; cacheKey: string | null }
  | { kind: "image"; uri: string; expiresAt: string | null; cacheKey: string }
  | { kind: "failed"; uri: null; cacheKey: string | null };

const NONE: ThumbView = { kind: "none", uri: null, cacheKey: null };

/**
 * Loads real per-page preview thumbnails for an Express prepared document with
 * bounded concurrency and an in-memory cache (`lib/expressPageThumbs.ts`).
 *
 * Pages are requested lazily up to `windowEnd`, at most `THUMB_CONCURRENCY`
 * concurrent requests across the hook's lifetime, with automatic backoff
 * retries on 503 `preview_busy`. In-flight reads are never stranded when
 * `windowEnd` grows on scroll or when `prepared` gets a new object reference
 * with the same paths; every pending retry timer is cleared on unmount.
 */
export function useExpressPageThumbs(
  prepared: ExpressPreviewFile | null | undefined,
  pageCount: number,
  windowEnd: number,
  enabled = true,
) {
  const [entries, setEntries] = useState<Record<string, ThumbView>>({});
  const [refreshTick, setRefreshTick] = useState(0);
  const mounted = useRef(true);
  const inFlight = useRef(new Set<string>());
  const settled = useRef(new Set<string>());
  const refreshed = useRef(new Set<string>());
  const pendingQueue = useRef<ReturnType<typeof requestedThumbSources>>([]);
  const queuedPaths = useRef(new Set<string>());
  const activeWorkers = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const sourcesKey = useMemo(() => {
    if (!enabled) return "";
    const list = requestedThumbSources(prepared, pageCount, windowEnd);
    return list.length ? JSON.stringify(list.map((source) => [source.page, source.downloadUrlPath])) : "";
  }, [enabled, prepared, pageCount, windowEnd]);

  // Component-lifetime cleanup: stop state updates and clear retry timers only on unmount.
  useEffect(() => {
    mounted.current = true;
    const activeTimers = timers.current;
    const activeQueued = queuedPaths.current;
    return () => {
      mounted.current = false;
      pendingQueue.current = [];
      activeQueued.clear();
      for (const timer of activeTimers) clearTimeout(timer);
      activeTimers.clear();
    };
  }, []);

  useEffect(() => {
    if (!enabled || !sourcesKey) return;
    const currentSources: PageImageSource[] = (JSON.parse(sourcesKey) as [number, string][]).map(([page, downloadUrlPath]) => ({
      page,
      downloadUrlPath,
      retryPath: null,
    }));
    if (!currentSources.length) return;

    // Enqueue only paths not yet cached, in flight, already queued, or settled.
    for (const source of currentSources) {
      const path = source.downloadUrlPath;
      if (readCachedThumb(path)) continue;
      if (inFlight.current.has(path) || queuedPaths.current.has(path) || settled.current.has(path)) continue;
      queuedPaths.current.add(path);
      pendingQueue.current.push(source);
    }

    if (!pendingQueue.current.length) return;

    const loadOne = async (source: (typeof currentSources)[number], attempt = 0): Promise<void> => {
      const path = source.downloadUrlPath;
      const cacheKey = thumbCacheKey(path);
      inFlight.current.add(path);
      try {
        const link = await api.getPagePreviewUrl(path);
        const entry = { uri: link.url, expiresAt: link.expiresAt ?? null };
        // Always cache a resolved signed URL even if the caller scrolled or unmounted.
        writeCachedThumb(path, entry);
        settled.current.add(path);
        if (mounted.current) {
          setEntries((all) => ({ ...all, [path]: { kind: "image", ...entry, cacheKey } }));
        }
      } catch (error: unknown) {
        if (!mounted.current) return;
        const failure = pagePreviewFailure(error, source.page);
        if (failure.code === "preview_busy" && attempt < THUMB_BUSY_RETRIES) {
          const waitMs = Math.max(400, failure.retryAfterMs || 800);
          await new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              timers.current.delete(timer);
              resolve();
            }, waitMs);
            timers.current.add(timer);
          });
          if (!mounted.current) return;
          return loadOne(source, attempt + 1);
        }
        settled.current.add(path);
        setEntries((all) => ({ ...all, [path]: { kind: "failed", uri: null, cacheKey } }));
      } finally {
        inFlight.current.delete(path);
      }
    };

    const runWorker = async () => {
      activeWorkers.current++;
      try {
        while (mounted.current && pendingQueue.current.length > 0) {
          const next = pendingQueue.current.shift();
          if (!next) break;
          queuedPaths.current.delete(next.downloadUrlPath);
          if (readCachedThumb(next.downloadUrlPath) || settled.current.has(next.downloadUrlPath)) continue;
          await loadOne(next);
        }
      } finally {
        activeWorkers.current--;
      }
    };

    const needed = Math.min(THUMB_CONCURRENCY - activeWorkers.current, pendingQueue.current.length);
    for (let i = 0; i < needed; i++) {
      void runWorker();
    }
  }, [enabled, sourcesKey, refreshTick]);

  const thumbFor = useCallback(
    (index: number): ThumbView => {
      if (!enabled) return NONE;
      if (prepared?.status === "pending") {
        return index < windowEnd ? { kind: "loading", uri: null, cacheKey: null } : NONE;
      }
      const source = pageImageSource(prepared, index);
      if (!source) return NONE;
      const path = source.downloadUrlPath;
      const cacheKey = thumbCacheKey(path);
      const cached = readCachedThumb(path);
      if (cached) return { kind: "image", ...cached, cacheKey };
      const local = entries[path];
      if (local) return local;
      return index < windowEnd ? { kind: "loading", uri: null, cacheKey } : NONE;
    },
    [enabled, prepared, entries, windowEnd],
  );

  const markUnrenderable = useCallback(
    (index: number) => {
      if (!enabled) return;
      const source = pageImageSource(prepared, index);
      if (!source) return;
      const path = source.downloadUrlPath;
      const cacheKey = thumbCacheKey(path);
      const current = entries[path] ?? readCachedThumb(path);
      const stale = current && "expiresAt" in current && photoLinkIsStale({ downloadUrlExpiresAt: current.expiresAt });
      dropCachedThumb(path);
      if (stale && !refreshed.current.has(path)) {
        refreshed.current.add(path);
        settled.current.delete(path);
        setEntries((all) => {
          const next = { ...all };
          delete next[path];
          return next;
        });
        setRefreshTick((tick) => tick + 1);
        return;
      }
      settled.current.add(path);
      setEntries((all) => ({ ...all, [path]: { kind: "failed", uri: null, cacheKey } }));
    },
    [enabled, prepared, entries],
  );

  return { thumbFor, markUnrenderable };
}
