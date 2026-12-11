import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import * as api from "@/lib/api";
import { pagePreviewFailure } from "@/lib/artworkPreview";
import type { ExpressPreviewFile } from "@/lib/api";
import { pageImageSource } from "@/lib/expressPreview";
import {
  dropCachedThumb,
  readCachedThumb,
  requestedThumbSources,
  THUMB_BUSY_RETRIES,
  THUMB_CONCURRENCY,
  writeCachedThumb,
} from "@/lib/expressPageThumbs";
import { photoLinkIsStale } from "@/lib/photoLinks";

export type ThumbView =
  | { kind: "none"; uri: null }
  | { kind: "loading"; uri: null }
  | { kind: "image"; uri: string; expiresAt: string | null }
  | { kind: "failed"; uri: null };

const NONE: ThumbView = { kind: "none", uri: null };
const LOADING: ThumbView = { kind: "loading", uri: null };
const FAILED: ThumbView = { kind: "failed", uri: null };

/**
 * Loads real per-page preview thumbnails for an Express prepared document with
 * bounded concurrency and an in-memory cache (`lib/expressPageThumbs.ts`).
 *
 * Pages are requested lazily up to `windowEnd`, at most `THUMB_CONCURRENCY` at
 * a time, with automatic backoff retries on 503 `preview_busy`. Every in-flight
 * timer is cleared on unmount so nothing leaks across screens or tests.
 */
export function useExpressPageThumbs(
  prepared: ExpressPreviewFile | null | undefined,
  pageCount: number,
  windowEnd: number,
  enabled = true,
) {
  const [entries, setEntries] = useState<Record<string, ThumbView>>({});
  const [refreshTick, setRefreshTick] = useState(0);
  const inFlight = useRef(new Set<string>());
  const settled = useRef(new Set<string>());
  const refreshed = useRef(new Set<string>());

  const sources = useMemo(
    () => (enabled ? requestedThumbSources(prepared, pageCount, windowEnd) : []),
    [enabled, prepared, pageCount, windowEnd],
  );
  const sourcesKey = useMemo(
    () => sources.map((source) => source.downloadUrlPath).join("\n"),
    [sources],
  );

  useEffect(() => {
    if (!enabled || !sources.length) return;
    let alive = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const queue = sources.filter((source) => {
      const path = source.downloadUrlPath;
      if (readCachedThumb(path)) return false;
      if (inFlight.current.has(path) || settled.current.has(path)) return false;
      return true;
    });

    if (!queue.length) return;

    let cursor = 0;

    const loadOne = async (source: (typeof sources)[number], attempt = 0): Promise<void> => {
      const path = source.downloadUrlPath;
      inFlight.current.add(path);
      try {
        const link = await api.getPagePreviewUrl(path);
        if (!alive) return;
        const entry = { uri: link.url, expiresAt: link.expiresAt ?? null };
        writeCachedThumb(path, entry);
        settled.current.add(path);
        setEntries((all) => ({ ...all, [path]: { kind: "image", ...entry } }));
      } catch (error: unknown) {
        if (!alive) return;
        const failure = pagePreviewFailure(error, source.page);
        if (failure.code === "preview_busy" && attempt < THUMB_BUSY_RETRIES) {
          const waitMs = Math.max(400, failure.retryAfterMs || 800);
          await new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              timers.delete(timer);
              resolve();
            }, waitMs);
            timers.add(timer);
          });
          if (!alive) return;
          return loadOne(source, attempt + 1);
        }
        settled.current.add(path);
        setEntries((all) => ({ ...all, [path]: FAILED }));
      } finally {
        inFlight.current.delete(path);
      }
    };

    const worker = async () => {
      while (alive && cursor < queue.length) {
        const next = queue[cursor++];
        if (!next) break;
        await loadOne(next);
      }
    };

    const workers = Math.min(THUMB_CONCURRENCY, queue.length);
    for (let i = 0; i < workers; i++) {
      void worker();
    }

    return () => {
      alive = false;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, [enabled, sourcesKey, refreshTick, sources]);

  const thumbFor = useCallback(
    (index: number): ThumbView => {
      if (!enabled) return NONE;
      const source = pageImageSource(prepared, index);
      if (!source) return NONE;
      const path = source.downloadUrlPath;
      const cached = readCachedThumb(path);
      if (cached) return { kind: "image", ...cached };
      const local = entries[path];
      if (local) return local;
      return index < windowEnd ? LOADING : NONE;
    },
    [enabled, prepared, entries, windowEnd],
  );

  const markUnrenderable = useCallback(
    (index: number) => {
      if (!enabled) return;
      const source = pageImageSource(prepared, index);
      if (!source) return;
      const path = source.downloadUrlPath;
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
      setEntries((all) => ({ ...all, [path]: FAILED }));
    },
    [enabled, prepared, entries],
  );

  return { thumbFor, markUnrenderable };
}
