/**
 * Is a held photo link still good?
 *
 * Every sample photo reaches the phone as a signed `downloadUrl` that GRIDGO's
 * storage honours for five minutes (`downloadUrlExpiresAt`). A screen holds its
 * board in state, and the app can sit in the background far longer than that —
 * so on resume the screen still draws links storage now answers with
 * `403 Request has expired`, and every tile used to read "This photo will not
 * load" at once. Nothing was wrong with the photos; the links were old.
 *
 * The fix is never a longer-lived link (that is a security trade on the
 * server): it is re-reading the board when what is held is stale. This module
 * only answers "stale?"; `hooks/usePhotoLinkRefresh.ts` owns the re-read and
 * `components/SamplePhoto.tsx` asks for it when a tile fails on an old link.
 */

import type { CatalogItem, CatalogPhoto } from "@/lib/api";

/**
 * How close to expiry a link counts as stale already. A large photo on mobile
 * data can take seconds to arrive, and a link that expires mid-transfer is as
 * dead as one that already has.
 */
export const PHOTO_LINK_MARGIN_MS = 30_000;

/**
 * How old a held read may be before a resume re-reads it regardless of what its
 * links say. Under the five-minute signing window by the margin above, so a
 * read with no expiry stamped on it is still refreshed before its links die.
 */
export const HELD_READ_MAX_AGE_MS = 240_000;

type ExpiringLink = { downloadUrlExpiresAt?: CatalogPhoto["downloadUrlExpiresAt"] | null } | null | undefined;

/**
 * Anything that holds signed photos: a listing, or an order's progress gallery
 * (`productionProgress`), whose links are signed the same way.
 */
export type PhotoHolder = { photos?: readonly ExpiringLink[] | null };

/** Milliseconds since epoch the link expires at, or null when it does not say. */
export function photoLinkExpiry(photo: ExpiringLink): number | null {
  const stamp = photo?.downloadUrlExpiresAt;
  if (!stamp) return null;
  const at = Date.parse(stamp);
  return Number.isFinite(at) ? at : null;
}

/**
 * True when the link has expired or will within the margin. A link with no
 * expiry (or an unreadable one) is not called stale: there is nothing to go on,
 * and a re-read on a guess is a request loop waiting to happen.
 */
export function photoLinkIsStale(photo: ExpiringLink, now: number = Date.now()): boolean {
  const at = photoLinkExpiry(photo);
  return at !== null && at - now <= PHOTO_LINK_MARGIN_MS;
}

/**
 * What `expo-image` loads for a signed photo: the link, cached under the key
 * naming its bytes rather than under the signed link itself.
 *
 * Every read signs the same photo afresh (a new `X-Amz-Signature` each time),
 * and storage answers with `cache-control: no-store`. A cache keyed by link
 * therefore missed on every screen that re-read its board, and the phone
 * downloaded the whole original again — the same photo, sometimes megabytes,
 * on the wall, the match and the listing sheet in turn. A file id (or the
 * server's `thumbCacheKey` / `mediumCacheKey` for small WebP copies) names one
 * stored object that never changes, so it is a safe key: the second screen,
 * and the next launch, paint from the phone. With no key the link is the key,
 * as before.
 */
export type PhotoSource = { uri: string; cacheKey?: string };

export function photoSource(
  url: string | null | undefined,
  fileId?: string | null,
): PhotoSource | null {
  if (!url) return null;
  return fileId ? { uri: url, cacheKey: fileId } : { uri: url };
}

/** A catalogue photo or shop logo that may carry GRIDGO's 400 px / 1200 px WebP copies. */
export type SizedPhoto = {
  fileId?: string | null;
  downloadUrl?: string | null;
  thumbUrl?: string | null;
  thumbCacheKey?: string | null;
  mediumUrl?: string | null;
  mediumCacheKey?: string | null;
};

export type PhotoSize = "thumb" | "medium" | "original";

/**
 * Pick the signed link and matching cache key for a catalogue photo or shop
 * logo at the requested size (`gridgo-api` `docs/STORAGE_API.md#small-photo-copies`).
 *
 * Falls back to `downloadUrl` and `fileId` when the copy fields are absent
 * (an older server or a photo not yet backfilled).
 */
export function photoVariant(
  photo: SizedPhoto | null | undefined,
  size: PhotoSize = "original",
): { url: string | null; cacheKey: string | null } {
  if (!photo) return { url: null, cacheKey: null };
  const original = { url: photo.downloadUrl ?? null, cacheKey: photo.fileId ?? null };
  const copy =
    size === "thumb"
      ? { url: photo.thumbUrl, cacheKey: photo.thumbCacheKey }
      : size === "medium"
        ? { url: photo.mediumUrl, cacheKey: photo.mediumCacheKey }
        : null;
  if (!copy?.url) return original;
  if (copy.cacheKey) return { url: copy.url, cacheKey: copy.cacheKey };
  // A copy link without its own key: the file id is safe only when the link
  // is the original's (a stock photo, or a server that has no copies yet).
  // Otherwise the link is the key, so a small copy never lands under the key
  // the full-screen loupe reads the original from.
  return { url: copy.url, cacheKey: copy.url === original.url ? original.cacheKey : null };
}

/** Memory first, then the phone's disk — `expo-image` keeps both across launches. */
export const PHOTO_CACHE_POLICY = "memory-disk" as const;

/** The soonest any photo on these listings expires, or null when none says. */
export function earliestPhotoExpiry(
  items: readonly (PhotoHolder | null | undefined)[],
): number | null {
  let earliest: number | null = null;
  for (const item of items) {
    for (const photo of item?.photos ?? []) {
      const at = photoLinkExpiry(photo);
      if (at !== null && (earliest === null || at < earliest)) earliest = at;
    }
  }
  return earliest;
}

/** True when any photo on these listings is stale. */
export function hasStalePhotoLink(
  items: readonly (PhotoHolder | null | undefined)[],
  now: number = Date.now(),
): boolean {
  const at = earliestPhotoExpiry(items);
  return at !== null && at - now <= PHOTO_LINK_MARGIN_MS;
}

/** Every listing on a set of shop boards, for `earliestPhotoExpiry`. */
export function boardListings(
  boards: readonly { services: readonly { items: readonly CatalogItem[] }[] }[],
): CatalogItem[] {
  return boards.flatMap((board) => board.services.flatMap((service) => service.items));
}

/**
 * The same listings with their photos taken from a fresher read, matched by
 * listing id. Only the photos move: a listing the fresh read no longer carries
 * keeps what it had, and nothing else on a held listing is overwritten — the
 * match screen's listings are the match's answer, and re-running the match to
 * renew a photo would quietly move the client to a different shop.
 */
export function withFreshPhotos<T extends Pick<CatalogItem, "id" | "photos">>(
  listings: readonly T[],
  fresh: readonly Pick<CatalogItem, "id" | "photos">[],
): T[] {
  const byId = new Map(fresh.map((item) => [item.id, item.photos]));
  return listings.map((listing) => {
    const photos = byId.get(listing.id);
    return photos ? { ...listing, photos } : listing;
  });
}

/**
 * Should a screen coming back to the foreground re-read what it holds?
 *
 * Yes when the read is older than `HELD_READ_MAX_AGE_MS`, or when its earliest
 * photo link is stale. No when nothing is held — there is nothing to refresh,
 * and the screen's own load will run.
 */
export function heldReadIsStale(
  held: { readAt: number | null; earliestExpiry: number | null },
  now: number = Date.now(),
): boolean {
  if (held.readAt === null) return false;
  if (now - held.readAt >= HELD_READ_MAX_AGE_MS) return true;
  return held.earliestExpiry !== null && held.earliestExpiry - now <= PHOTO_LINK_MARGIN_MS;
}
