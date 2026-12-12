/**
 * The read behind the shop profile on the Express map (gridgo-client#560):
 * `GET /shops/:supplierId/profile` (gridgo-api `docs/SHOP_PROFILE_API.md`),
 * read forgivingly. Kept free of runtime imports so `lib/api.ts` can use it.
 */
import { photoLinkIsStale } from "@/lib/photoLinks";

export type ProfileTab = "services" | "work" | "reviews";

export type ProfilePhoto = {
  fileId: string;
  kind: "listing_photo" | "shop_front";
  serviceKey: string;
  serviceName: string | null;
  listingName: string | null;
  altText: string | null;
  thumbUrl: string | null;
  thumbCacheKey: string | null;
  mediumUrl: string | null;
  mediumCacheKey: string | null;
  downloadUrl: string | null;
  downloadUrlExpiresAt: string | null;
};

export type ProfileWeekday = {
  weekday: number;
  closed: boolean;
  opensMinute: number | null;
  closesMinute: number | null;
};

export type ProfileHours = {
  isOpenNow: boolean;
  temporarilyClosed: boolean;
  closedToday: boolean;
  usingDefaultHours: boolean;
  closesAt: string | null;
  nextOpeningAt: string | null;
  weekly: ProfileWeekday[];
};

export type ProfileService = {
  serviceKey: string;
  name: string;
  symbol: string;
  express: boolean;
  fromPriceMinor: number | null;
  unit: string | null;
  packageQty: number | null;
};

export type ProfileReview = {
  id: string;
  reviewer: string;
  /** Only from GRIDGO's minimum number of reviews up. */
  qualityStars: number | null;
  comment: string | null;
  orderedItem: string | null;
  createdAt: string | null;
};

export type ShopProfile = {
  supplierId: string;
  home: boolean;
  name: string;
  initials: string;
  verified: boolean;
  distanceMeters: number | null;
  logo: Pick<ProfilePhoto, "fileId" | "thumbUrl" | "thumbCacheKey" | "downloadUrl"> | null;
  fulfillment: { pickup: boolean; delivery: boolean };
  hours: ProfileHours | null;
  accepted: string[];
  services: ProfileService[];
  work: {
    samplePhotos: ProfilePhoto[];
    chips: { key: string; label: string; count: number }[];
    photos: ProfilePhoto[];
  };
  reviews: {
    starsVisible: boolean;
    summary: { average: number; count: number; starBars: { stars: number; count: number }[] } | null;
    featured: ProfileReview | null;
    items: ProfileReview[];
  };
};

/** The switch GRIDGO sends on `GET /settings`; absent (an older API) is off. */
export function shopProfileOn(settings: { shopProfile?: { enabled?: boolean } | null } | null | undefined): boolean {
  return settings?.shopProfile?.enabled === true;
}

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null);
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function readPhoto(value: unknown): ProfilePhoto | null {
  const row = obj(value);
  const fileId = str(row?.fileId);
  if (!row || !fileId) return null;
  return {
    fileId,
    kind: row.kind === "shop_front" ? "shop_front" : "listing_photo",
    serviceKey: str(row.serviceKey) ?? "",
    serviceName: str(row.serviceName),
    listingName: str(row.listingName),
    altText: str(row.altText),
    thumbUrl: str(row.thumbUrl),
    thumbCacheKey: str(row.thumbCacheKey),
    mediumUrl: str(row.mediumUrl),
    mediumCacheKey: str(row.mediumCacheKey),
    downloadUrl: str(row.downloadUrl),
    downloadUrlExpiresAt: str(row.downloadUrlExpiresAt),
  };
}

function readReview(value: unknown, starsVisible: boolean): ProfileReview | null {
  const row = obj(value);
  const id = str(row?.id);
  const reviewer = str(row?.reviewer);
  if (!row || !id || !reviewer) return null;
  const stars = num(row.qualityStars);
  return {
    id,
    reviewer,
    // Stars never show under GRIDGO's minimum, whatever a row carries.
    qualityStars: starsVisible && stars != null && stars >= 1 && stars <= 5 ? Math.round(stars) : null,
    comment: str(row.comment),
    orderedItem: str(row.orderedItem),
    createdAt: str(row.createdAt),
  };
}

/** `GET /shops/:supplierId/profile`'s `profile`, or null when it is not one. */
export function parseShopProfile(body: unknown): ShopProfile | null {
  const row = obj(obj(body)?.profile);
  const supplierId = str(row?.supplierId);
  const name = str(row?.name);
  if (!row || !supplierId || !name) return null;

  const hoursRow = obj(row.hours);
  const hours: ProfileHours | null = hoursRow
    ? {
        isOpenNow: hoursRow.isOpenNow === true,
        temporarilyClosed: hoursRow.temporarilyClosed === true,
        closedToday: hoursRow.closedToday === true,
        usingDefaultHours: hoursRow.usingDefaultHours === true,
        closesAt: str(hoursRow.closesAt),
        nextOpeningAt: str(hoursRow.nextOpeningAt),
        weekly: list(hoursRow.weekly).flatMap((day) => {
          const d = obj(day);
          const weekday = num(d?.weekday);
          if (!d || weekday == null) return [];
          return [{ weekday, closed: d.closed === true, opensMinute: num(d.opensMinute), closesMinute: num(d.closesMinute) }];
        }),
      }
    : null;

  const formats = obj(row.acceptedFormats);
  const accepted = [...list(formats?.files), ...list(formats?.links)]
    .map((format) => str(obj(format)?.displayName))
    .filter((label): label is string => label != null);

  const services = list(row.services).flatMap((value): ProfileService[] => {
    const s = obj(value);
    const serviceKey = str(s?.serviceKey);
    const serviceName = str(s?.name);
    if (!s || !serviceKey || !serviceName) return [];
    return [
      {
        serviceKey,
        name: serviceName,
        symbol: str(s.symbol) ?? "print",
        express: s.express === true,
        fromPriceMinor: num(s.fromPriceMinor),
        unit: str(s.unit),
        packageQty: num(s.packageQty),
      },
    ];
  });

  const work = obj(row.work);
  const photos = list(work?.photos).map(readPhoto).filter((photo): photo is ProfilePhoto => photo != null);
  const samplePhotos = list(work?.samplePhotos).map(readPhoto).filter((photo): photo is ProfilePhoto => photo != null).slice(0, 3);
  const chips = list(work?.chips).flatMap((value) => {
    const c = obj(value);
    const key = str(c?.key);
    const label = str(c?.label);
    return c && key && label ? [{ key, label, count: num(c.count) ?? 0 }] : [];
  });

  const reviewsRow = obj(row.reviews);
  const summaryRow = obj(reviewsRow?.summary);
  const starsVisible = reviewsRow?.starsVisible === true && summaryRow != null;
  const average = num(summaryRow?.average);
  const count = num(summaryRow?.count);
  const summary =
    starsVisible && average != null && count != null
      ? {
          average,
          count,
          starBars: list(summaryRow?.starBars).flatMap((bar) => {
            const b = obj(bar);
            const stars = num(b?.stars);
            return b && stars != null ? [{ stars, count: num(b.count) ?? 0 }] : [];
          }),
        }
      : null;
  const shown = summary != null;
  const items = list(reviewsRow?.items).map((item) => readReview(item, shown)).filter((item): item is ProfileReview => item != null);

  const logoRow = readPhoto(row.logo);
  const home = row.printerType === "home";
  return {
    supplierId,
    home,
    name,
    initials: str(row.initials) ?? name.slice(0, 2).toUpperCase(),
    verified: row.verified === true,
    distanceMeters: num(row.distanceMeters),
    logo: home || !logoRow ? null : logoRow,
    fulfillment: { pickup: obj(row.fulfillment)?.pickup === true, delivery: obj(row.fulfillment)?.delivery === true },
    hours,
    accepted,
    services,
    // A home printer never shows shop media, whatever a row carries.
    work: { samplePhotos: home ? [] : samplePhotos, chips: home ? [] : chips, photos: home ? [] : photos },
    reviews: {
      starsVisible: shown,
      summary,
      featured: readReview(reviewsRow?.featuredReview, shown),
      items,
    },
  };
}

/** True once a photo link GRIDGO signed is about to lapse: the profile is read again. */
export function profileLinksStale(profile: ShopProfile, now: number = Date.now()): boolean {
  return [...profile.work.samplePhotos, ...profile.work.photos].some((photo) => photoLinkIsStale(photo, now));
}

