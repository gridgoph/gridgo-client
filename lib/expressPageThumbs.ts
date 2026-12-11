/**
 * Pure helpers and bounded in-memory URL cache for Express per-page preview
 * thumbnails (`POST /express/preview` -> `pages[i].preview.downloadUrlPath`).
 *
 * Kept pure and separate from the React hook so windowing, caching, staleness
 * eviction and concurrency bounds can be unit-tested directly without timers.
 */

import type { ExpressPreviewFile } from "@/lib/api";
import type { ExpressPrint } from "@/lib/express";
import { pageImageSource, specKey, type PageImageSource } from "@/lib/expressPreview";
import { photoLinkIsStale } from "@/lib/photoLinks";

/** How many page thumbnails load right away (covers a typical 10–12 page PDF). */
export const THUMB_INITIAL_WINDOW = 12;
/** Extra pages fetched ahead of the right edge as the client scrolls a long PDF. */
export const THUMB_SCROLL_AHEAD = 6;
/** Concurrent page-preview URL reads: gentle on the server's PDF renderer. */
export const THUMB_CONCURRENCY = 3;
/** Automatic retries on 503 preview_busy before giving up on a thumbnail. */
export const THUMB_BUSY_RETRIES = 3;
/** Maximum cached signed thumbnail URLs held in memory. */
export const THUMB_CACHE_MAX = 120;

export type CachedThumb = { uri: string; expiresAt: string | null };

/**
 * Stable `expo-image` disk/memory cache key for a prepared page preview.
 * Signed URLs rotate every 15 minutes, while `downloadUrlPath` is keyed by the
 * content-addressed `outputFileId` and page number, so `expo-image` reuses the
 * cached bitmap across URL refreshes and screen revisits.
 */
export function thumbCacheKey(downloadUrlPath: string): string {
  return `express-thumb:${downloadUrlPath}`;
}

const thumbCache = new Map<string, CachedThumb>();

/** Read a fresh signed URL from the in-memory cache; evicts stale entries. */
export function readCachedThumb(path: string, now = Date.now()): CachedThumb | null {
  const hit = thumbCache.get(path);
  if (!hit) return null;
  if (photoLinkIsStale({ downloadUrlExpiresAt: hit.expiresAt }, now)) {
    thumbCache.delete(path);
    return null;
  }
  return hit;
}

/** Store a signed URL, trimming the oldest entry once over THUMB_CACHE_MAX. */
export function writeCachedThumb(path: string, entry: CachedThumb): void {
  if (thumbCache.has(path)) thumbCache.delete(path);
  thumbCache.set(path, entry);
  while (thumbCache.size > THUMB_CACHE_MAX) {
    const oldest = thumbCache.keys().next().value;
    if (oldest === undefined) break;
    thumbCache.delete(oldest);
  }
}

export function dropCachedThumb(path: string): void {
  thumbCache.delete(path);
}

export function clearThumbCache(): void {
  thumbCache.clear();
}

/**
 * The ordered list of page preview sources to load up to `windowEnd`.
 * Pages without a server preview resolver are omitted.
 */
export function requestedThumbSources(
  prepared: ExpressPreviewFile | null | undefined,
  pageCount: number,
  windowEnd: number,
): PageImageSource[] {
  if (!prepared || prepared.status !== "ready" || pageCount <= 0) return [];
  const limit = Math.min(pageCount, Math.max(1, windowEnd));
  const list: PageImageSource[] = [];
  for (let index = 0; index < limit; index++) {
    const source = pageImageSource(prepared, index);
    if (source) list.push(source);
  }
  return list;
}

/**
 * Picks the best ready prepared preview for rendering page thumbnails.
 *
 * For Documents, prefers the same-geometry `Auto` preview even after a
 * `Choose` or `All B&W` output becomes ready: `RealPageThumb` already applies
 * per-page grayscale locally, so keeping the `Auto` output avoids flashing all
 * thumbnails back to skeletons and avoids re-rendering up to 12 pages on the
 * server on every colour tap. Paper, orientation, layout, sides and page-range
 * changes still switch to the new geometry's preview.
 */
export function readyPreviewForThumbnails(
  previews: Record<string, ExpressPreviewFile>,
  print: ExpressPrint,
): ExpressPreviewFile | null {
  const exactKey = specKey(print);
  const exact = previews[exactKey];
  if (print.product === "documents") {
    const auto = previews[specKey({ ...print, colourMode: "auto", colourPages: "" })];
    if (auto?.status === "ready") return auto;
    if (exact?.status === "ready") return exact;
    const target = JSON.parse(exactKey) as unknown[];
    let bwFallback: ExpressPreviewFile | null = null;
    for (const [key, value] of Object.entries(previews)) {
      if (value?.status !== "ready") continue;
      try {
        const parsed = JSON.parse(key) as unknown[];
        if (
          parsed[0] === target[0] &&
          parsed[1] === target[1] &&
          parsed[4] === target[4] &&
          parsed[5] === target[5] &&
          parsed[6] === target[6] &&
          parsed[7] === target[7] &&
          parsed[8] === target[8]
        ) {
          // Prefer a colour-preserving output over all_bw when available.
          if (parsed[2] !== "all_bw") return value;
          bwFallback = value;
        }
      } catch {
        continue;
      }
    }
    if (bwFallback) return bwFallback;
  }
  return exact ?? null;
}

/**
 * Expand the thumbnail fetch window as the client scrolls a horizontal page
 * strip, never shrinking an already-loaded window.
 */
export function nextThumbWindow(
  currentEnd: number,
  scrollX: number,
  viewportWidth: number,
  itemStride: number,
  totalPages: number,
): number {
  if (totalPages <= 0 || itemStride <= 0) return currentEnd;
  const visibleEnd = Math.ceil((Math.max(0, scrollX) + Math.max(0, viewportWidth)) / itemStride);
  return Math.min(totalPages, Math.max(currentEnd, visibleEnd + THUMB_SCROLL_AHEAD));
}
