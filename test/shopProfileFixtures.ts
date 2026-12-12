import type { ExpressShop, PlatformSettings } from "@/lib/api";
import { parseShopProfile, type ShopProfile } from "@/lib/shopProfileRead";
import { usePlatformSettings } from "@/store/platformSettings";
import { useShopProfiles } from "@/store/shopProfiles";
import { printerCard } from "@/test/whoPrintsFixtures";

/** GRIDGO's `shopProfile` switch on `GET /settings`, on or off. */
export function setShopProfileSwitch(on: boolean) {
  const current = usePlatformSettings.getState().settings ?? ({} as PlatformSettings);
  usePlatformSettings.setState({ settings: { ...current, shopProfile: { enabled: on } } as PlatformSettings });
  useShopProfiles.getState().reset();
}

const photo = (fileId: string, serviceKey: string, serviceName: string, listingName: string | null, kind = "listing_photo") => ({
  fileId,
  kind,
  serviceKey,
  serviceName,
  listingName,
  altText: null,
  thumbUrl: `https://files.test/${fileId}.thumb.webp`,
  thumbCacheKey: `${fileId}.thumb`,
  mediumUrl: `https://files.test/${fileId}.medium.webp`,
  mediumCacheKey: `${fileId}.medium`,
  downloadUrl: `https://files.test/${fileId}.jpg`,
  downloadUrlExpiresAt: "2099-01-01T00:00:00.000Z",
});

const MON_SAT_8_TO_5 = [1, 2, 3, 4, 5, 6, 0].map((weekday) =>
  weekday === 0
    ? { weekday, closed: true, opensMinute: null, closesMinute: null, windows: [] }
    : { weekday, closed: false, opensMinute: 480, closesMinute: 1020, windows: [{ opensMinute: 480, closesMinute: 1020 }] },
);

/** A `GET /shops/:id/profile` body, shaped as gridgo-api sends it. */
export function profileBody(overrides: Record<string, unknown> = {}) {
  const photos = [
    photo("ph1", "flyers", "Flyers", "Grand opening flyer"),
    photo("ph2", "brochures", "Brochures", "Tri-fold brochure"),
    photo("ph3", "flyers", "Flyers", "Menu flyer"),
    photo("ph4", "shop_front", "Shop front", null, "shop_front"),
  ];
  return {
    profile: {
      supplierId: "shop_b",
      printerType: "shop",
      name: "Sample Print Hub",
      initials: "SP",
      verified: true,
      verificationLevel: "verified",
      distanceMeters: null,
      logo: null,
      fulfillment: { pickup: true, delivery: true },
      hours: {
        timeZone: "Asia/Manila",
        isOpenNow: true,
        temporarilyClosed: false,
        closedToday: false,
        usingDefaultHours: false,
        closesAt: "2099-01-05T12:00:00.000Z",
        nextOpeningAt: null,
        todayWindows: [],
        weekly: MON_SAT_8_TO_5,
      },
      acceptedFormats: { files: [{ code: "pdf", displayName: "PDF", extensions: [".pdf"] }], links: [{ code: "canva_link", displayName: "Canva" }] },
      services: [
        { serviceKey: "document_printing", name: "Document printing", symbol: "document", express: true, fromPriceMinor: 300, unit: "page", packageQty: null },
        { serviceKey: "flyers", name: "Flyers", symbol: "flyer", express: false, fromPriceMinor: 48000, unit: "pack", packageQty: 100 },
      ],
      work: {
        photoCount: photos.length,
        samplePhotos: photos.slice(0, 3),
        chips: [
          { key: "flyers", label: "Flyers", count: 2 },
          { key: "brochures", label: "Brochures", count: 1 },
          { key: "shop_front", label: "Shop front", count: 1 },
        ],
        photos,
      },
      reviews: {
        starsVisible: true,
        minimumReviewsForStars: 5,
        summary: { average: 4.8, count: 32, starBars: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: stars === 5 ? 30 : stars === 4 ? 2 : 0 })), topTags: [] },
        featuredReview: { id: "r1", reviewer: "Mara D.", qualityStars: 5, tags: [], comment: "Clean print, ready early.", orderedItem: "Flyers", createdAt: "2026-11-28T00:00:00.000Z" },
        items: [
          { id: "r1", reviewer: "Mara D.", qualityStars: 5, tags: [], comment: "Clean print, ready early.", orderedItem: "Flyers", createdAt: "2026-11-28T00:00:00.000Z" },
          { id: "r2", reviewer: "Jun P.", qualityStars: 4, tags: [], comment: "Colours matched my Canva file.", orderedItem: "Business cards", createdAt: "2026-11-01T00:00:00.000Z" },
        ],
      },
      ...overrides,
    },
  };
}

export function profileOf(overrides: Record<string, unknown> = {}): ShopProfile {
  const parsed = parseShopProfile(profileBody(overrides));
  if (!parsed) throw new Error("fixture did not parse");
  return parsed;
}

/** A shop closed by its hours, under 5 reviews, unverified, as Image 2 draws it. */
export function closedProfileOf(overrides: Record<string, unknown> = {}): ShopProfile {
  return profileOf({
    supplierId: "shop_closed",
    name: "Sample Blueprint",
    initials: "SB",
    verified: false,
    verificationLevel: "starter",
    hours: {
      timeZone: "Asia/Manila",
      isOpenNow: false,
      temporarilyClosed: false,
      closedToday: true,
      usingDefaultHours: false,
      closesAt: null,
      nextOpeningAt: "2099-01-05T00:00:00.000Z",
      todayWindows: [],
      weekly: MON_SAT_8_TO_5,
    },
    reviews: {
      starsVisible: false,
      minimumReviewsForStars: 5,
      summary: null,
      featuredReview: { id: "c1", reviewer: "Carlo M.", tags: [], comment: "Sharp lines, true to scale.", orderedItem: "Plans", createdAt: "2026-12-01T00:00:00.000Z" },
      items: [
        // A row that carried stars under the minimum still shows none.
        { id: "c1", reviewer: "Carlo M.", qualityStars: 5, tags: [], comment: "Sharp lines, true to scale.", orderedItem: "Plans", createdAt: "2026-12-01T00:00:00.000Z" },
        { id: "c2", reviewer: "Ana L.", tags: [], comment: "Quick and careful.", orderedItem: "Blueprint", createdAt: "2026-11-20T00:00:00.000Z" },
      ],
    },
    ...overrides,
  });
}

/** An open, priced shop's card on the map. */
export function openShopCard(overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "shop_b",
    name: "Sample Print Hub",
    rating: { average: 4.8, count: 32 },
    price: { totalMinor: 4350, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4350, totalMinor: 4350 } as ExpressShop["quote"],
    ...overrides,
  });
}

/** A shop closed now, as the map greys it. */
export function closedShopCard(overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "shop_closed",
    name: "Sample Blueprint",
    catalogItemIds: [],
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_now",
    quote: null,
    price: null,
    location: { lat: 7.074, lng: 125.614 },
    ...overrides,
  });
}
