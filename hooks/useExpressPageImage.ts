import { useCallback, useEffect, useRef, useState } from "react";

import * as api from "@/lib/api";
import { pagePreviewFailure, type ArtworkPreviewFailure } from "@/lib/artworkPreview";
import type { PageImageSource } from "@/lib/expressPreview";
import { photoLinkIsStale } from "@/lib/photoLinks";

/** What one page of the viewer shows. */
export type PageImage =
  | { kind: "loading" }
  | { kind: "image"; uri: string; expiresAt: string | null }
  | { kind: "failed"; failure: ArtworkPreviewFailure };

type Entry = PageImage & { path: string; blockedUntil?: number };

/** A busy renderer is asked again on its own, this many times, before Retry is the client's. */
const BUSY_REREADS = 3;

const LOADING: PageImage = { kind: "loading" };

/**
 * The picture of the viewer's current page of a prepared Express print
 * (gridgo-api#484, report CEB14BA0). GRIDGO renders a page the first time it
 * is asked, so the read itself is the "still rendering" wait; a busy renderer
 * (503) is re-read on its own after the wait it asked for, and any other
 * failure holds a Retry that goes through the page's own retry route.
 *
 * Pictures already resolved stay for the viewer's life, so swiping back is
 * instant. A link that expired while the viewer was open is re-signed rather
 * than called broken.
 */
export function useExpressPageImage(source: PageImageSource | null) {
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [run, setRun] = useState<{ path: string; retry: boolean; attempt: number } | null>(null);
  const busyReads = useRef<Record<string, number>>({});
  const reported = useRef(new Set<string>());
  const path = source?.downloadUrlPath ?? null;
  const entry = path ? entries[path] : undefined;

  const put = useCallback((key: string, next: PageImage, blockedUntil?: number) => {
    setEntries((all) => ({ ...all, [key]: { ...next, path: key, ...(blockedUntil ? { blockedUntil } : {}) } }));
  }, []);

  // Read the page the first time it is shown, and again whenever `run` asks.
  const wanted = path && (!entry || (run?.path === path && entry.kind === "loading")) ? path : null;
  const retrying = run?.path === path ? run.retry : false;
  const attempt = run?.path === path ? run.attempt : 0;
  const retryPath = source?.retryPath ?? null;
  const page = source?.page ?? 1;
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    const key = wanted;
    const read = retrying && retryPath ? api.retryPagePreview(retryPath) : api.getPagePreviewUrl(key);
    read
      .then((link) => {
        if (!alive) return;
        busyReads.current[key] = 0;
        put(key, { kind: "image", uri: link.url, expiresAt: link.expiresAt ?? null });
      })
      .catch((error: unknown) => {
        if (!alive) return;
        const failure = pagePreviewFailure(error, page);
        const until = failure.retryAfterMs > 0 ? Date.now() + failure.retryAfterMs : undefined;
        put(key, { kind: "failed", failure }, until);
      });
    return () => {
      alive = false;
    };
    // `attempt` re-runs the read for a Retry of the same page.
  }, [wanted, retrying, retryPath, page, attempt, put]);

  // A busy renderer: read again on its own once the wait has passed.
  const busyUntil = entry?.kind === "failed" && entry.failure.code === "preview_busy" ? (entry.blockedUntil ?? 0) : 0;
  useEffect(() => {
    if (!path || !busyUntil) return;
    const count = busyReads.current[path] ?? 0;
    if (count >= BUSY_REREADS) return;
    const key = path;
    const timer = setTimeout(() => {
      busyReads.current[key] = count + 1;
      put(key, LOADING);
      setRun((value) => ({ path: key, retry: false, attempt: (value?.attempt ?? 0) + 1 }));
    }, Math.max(0, busyUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [path, busyUntil, put]);

  // Hold Retry for the wait GRIDGO asked for.
  const [held, setHeld] = useState<string | null>(null);
  const blockedUntil = entry?.kind === "failed" ? (entry.blockedUntil ?? 0) : 0;
  useEffect(() => {
    if (!path || !blockedUntil) return;
    const key = path;
    const start = setTimeout(() => setHeld(key), 0);
    const timer = setTimeout(() => setHeld((value) => (value === key ? null : value)), Math.max(0, blockedUntil - Date.now()));
    return () => {
      clearTimeout(start);
      clearTimeout(timer);
    };
  }, [path, blockedUntil]);

  const view: PageImage = !path ? LOADING : entry ?? LOADING;

  const retry = useCallback(() => {
    if (!path) return;
    const failed = entries[path]?.kind === "failed";
    put(path, LOADING);
    setRun((value) => ({ path, retry: failed && Boolean(retryPath), attempt: (value?.attempt ?? 0) + 1 }));
  }, [path, entries, retryPath, put]);

  /** `Image` could not draw the signed link. */
  const markUnrenderable = useCallback(() => {
    if (!path) return;
    const current = entries[path];
    if (!current || current.kind !== "image") return;
    if (photoLinkIsStale({ downloadUrlExpiresAt: current.expiresAt })) {
      put(path, LOADING);
      setRun((value) => ({ path, retry: false, attempt: (value?.attempt ?? 0) + 1 }));
      return;
    }
    put(path, { kind: "failed", failure: pagePreviewFailure("image_load_failed", page) });
    const fileId = path.split("/")[2];
    if (fileId && !reported.current.has(current.uri)) {
      reported.current.add(current.uri);
      api.reportFilePreviewFailure(decodeURIComponent(fileId), "image_load_failed").catch(() => {
        /* Best effort: the page already says what failed. */
      });
    }
  }, [path, entries, page, put]);

  return {
    view,
    retry,
    markUnrenderable,
    /** True while GRIDGO has asked the phone to wait before another Retry. */
    retryBlocked: held != null && held === path,
  };
}
