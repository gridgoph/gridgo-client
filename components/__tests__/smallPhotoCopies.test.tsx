import { cleanup, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { CategorySampleCard, CategorySampleRow } from "@/components/CategorySample";
import { HomeFeaturedPrints } from "@/components/HomeFeaturedPrints";
import { ListingGallery } from "@/components/ListingGallery";
import { OtherListingRow } from "@/components/OtherListingRow";
import { PlanExpressRow, PlanExpressTile } from "@/components/PlanExpressCard";
import { SamplePhotoViewer, ZoomablePhoto } from "@/components/SamplePhotoViewer";
import { TopPickCard } from "@/components/TopPickCard";
import { shopOf } from "@/components/express/AcceptFirstScreen";
import { PrinterCard } from "@/components/express/PrinterCard";
import { ShopInitials } from "@/components/express/ShopRating";
import type { CatalogItem, CatalogPhoto, MatchListing, MatchResult, ShopLogo } from "@/lib/api";
import { featuredPrintsFrom } from "@/lib/homeSamples";
import type { ProductSubcategory } from "@/lib/productCategories";
import { usePlatformSettings } from "@/store/platformSettings";
import { imageSource } from "@/test/imageSource";
import { printerCard } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false }),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const inSafeArea = (ui: ReactElement) => <SafeAreaProvider initialMetrics={METRICS}>{ui}</SafeAreaProvider>;

const EXPIRES = "2999-01-01T00:00:00.000Z";

function catalogPhoto(n: number, withCopies: boolean): CatalogPhoto {
  return {
    fileId: `file_${n}`,
    sortOrder: n,
    altText: `Sample ${n}`,
    url: `/catalog/media/file_${n}`,
    downloadUrl: `https://storage.example/orig_${n}.jpg?sig=1`,
    downloadUrlExpiresAt: EXPIRES,
    ...(withCopies
      ? {
          thumbUrl: `https://storage.example/thumb_${n}.webp?sig=1`,
          thumbCacheKey: `file_${n}:thumb-v1`,
          mediumUrl: `https://storage.example/medium_${n}.webp?sig=1`,
          mediumCacheKey: `file_${n}:medium-v1`,
          hasSmallCopy: true,
        }
      : {}),
  };
}

function logoFixture(id: string, withCopies: boolean): ShopLogo {
  return {
    fileId: id,
    url: `/catalog/media/${id}`,
    downloadUrl: `https://storage.example/${id}_orig.png?sig=1`,
    downloadUrlExpiresAt: EXPIRES,
    ...(withCopies
      ? {
          thumbUrl: `https://storage.example/${id}_thumb.webp?sig=1`,
          thumbCacheKey: `${id}:thumb-v1`,
          mediumUrl: `https://storage.example/${id}_medium.webp?sig=1`,
          mediumCacheKey: `${id}:medium-v1`,
          hasSmallCopy: true,
        }
      : {}),
  };
}

const SUBCATEGORY: ProductSubcategory = {
  code: "flyers",
  name: "Flyers",
  examples: "Single sheets",
  productFamilyIds: [],
};

function makeListing(photos: CatalogPhoto[]): CatalogItem {
  return {
    id: "sci_1",
    supplierId: "sup_1",
    supplierServiceId: "svc_1",
    categoryCode: "marketing_collateral",
    subcategoryCode: "flyers",
    name: "Glossy Flyers",
    description: null,
    basePriceMinor: 40_000,
    fromPriceMinor: 40_000,
    clientFromPriceMinor: 44_000,
    effectivePriceMinor: null,
    pricingUnit: "per_unit",
    packageQty: null,
    measurementKind: "none",
    measureUnit: null,
    minimumWidthMilli: null,
    minimumHeightMilli: null,
    minimumLengthMilli: null,
    minimumOrderQuantity: null,
    priceTiers: [],
    speedTiers: [],
    pricingBasis: "per_unit",
    turnaroundMode: "override",
    turnaroundHours: 24,
    rush: null,
    acceptedFormats: [],
    photos,
    prepSteps: [],
    optionGroups: [],
    version: 1,
    serviceVersion: 1,
  };
}

function makeMatchListing(photos: CatalogPhoto[]): MatchListing {
  return {
    ...makeListing(photos),
    placeInLine: 1,
    readyBy: "2099-01-05T08:00:00.000Z",
    distanceZone: { key: "nearby", label: "Nearby" },
    distanceKm: 1.5,
    rating: undefined,
  };
}

function makeMatch(listing: MatchListing): MatchResult {
  return {
    matched: true,
    supplierId: listing.supplierId,
    shop: null,
    listings: [listing],
    otherListings: [],
    queue: { jobsAhead: 0 },
    promiseBy: listing.readyBy ?? null,
    distanceZone: { key: "nearby", label: "Nearby" },
    rating: undefined,
    matchReason: { code: "balanced", label: "Balanced pick" },
  } as unknown as MatchResult;
}

type TreeNode = { type: string; props: Record<string, unknown>; children: (TreeNode | string)[] | null };

function expoImages(tree: TreeNode | TreeNode[] | null): TreeNode[] {
  if (!tree) return [];
  if (Array.isArray(tree)) return tree.flatMap(expoImages);
  const own = tree.type.includes("ExpoImage") ? [tree] : [];
  return [...own, ...(tree.children ?? []).flatMap((child) => (typeof child === "string" ? [] : expoImages(child)))];
}

beforeEach(() => {
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt({
    issueWindowHours: 24,
    serviceFeeRateBps: 1000,
    deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
  });
});

afterEach(async () => {
  await cleanup();
});

describe("Small photo copies across client surfaces (gridgo-api#629)", () => {
  it("CategorySampleCard and CategorySampleRow use thumbUrl + thumbCacheKey and fall back to downloadUrl + fileId", async () => {
    const withCopy = makeListing([catalogPhoto(1, true)]);
    const legacy = makeListing([catalogPhoto(2, false)]);

    await render(inSafeArea(<CategorySampleCard subcategory={SUBCATEGORY} listing={withCopy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });

    await cleanup();
    await render(inSafeArea(<CategorySampleCard subcategory={SUBCATEGORY} listing={legacy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });

    await cleanup();
    await render(inSafeArea(<CategorySampleRow subcategory={SUBCATEGORY} listing={withCopy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });

    await cleanup();
    await render(inSafeArea(<CategorySampleRow subcategory={SUBCATEGORY} listing={legacy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });
  });

  it("TopPickCard and OtherListingRow use thumbUrl + thumbCacheKey and fall back to downloadUrl + fileId", async () => {
    const withCopy = makeMatchListing([catalogPhoto(1, true)]);
    const legacy = makeMatchListing([catalogPhoto(2, false)]);

    await render(inSafeArea(<TopPickCard match={makeMatch(withCopy)} listing={withCopy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });

    await cleanup();
    await render(inSafeArea(<TopPickCard match={makeMatch(legacy)} listing={legacy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });

    await cleanup();
    await render(inSafeArea(<OtherListingRow listing={withCopy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });

    await cleanup();
    await render(inSafeArea(<OtherListingRow listing={legacy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });
  });

  it("HomeFeaturedPrints uses thumbUrl + thumbCacheKey and falls back to downloadUrl + fileId", async () => {
    const samples = featuredPrintsFrom({
      items: [
        {
          id: "sci_copy",
          name: "Flyers",
          categoryCode: "marketing_collateral",
          subcategoryCode: "flyers",
          clientFromPriceMinor: 44_000,
          pricingUnit: "per_unit",
          photos: [catalogPhoto(1, true)],
        },
        {
          id: "sci_legacy",
          name: "Cards",
          categoryCode: "marketing_collateral",
          subcategoryCode: "cards",
          clientFromPriceMinor: 50_000,
          pricingUnit: "per_unit",
          photos: [catalogPhoto(2, false)],
        },
      ],
    });

    await render(<HomeFeaturedPrints samples={samples} loading={false} onPick={jest.fn()} onSeeAll={jest.fn()} />);
    const images = screen.getAllByTestId("sample-photo-image");
    expect(images).toHaveLength(2);
    expect(imageSource(images[0])).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });
    expect(imageSource(images[1])).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });
  });

  it("PlanExpressRow and PlanExpressTile use thumbUrl + thumbCacheKey and fall back to downloadUrl + fileId", async () => {
    const plan = { planType: "blue_ink" as const, line: "Blue ink on white paper" };
    const withCopy = makeListing([catalogPhoto(1, true)]);
    const legacy = makeListing([catalogPhoto(2, false)]);

    await render(inSafeArea(<PlanExpressRow name="Digital Blueprint" plan={plan} listing={withCopy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-thumbnail"))).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });

    await cleanup();
    await render(inSafeArea(<PlanExpressRow name="Digital Blueprint" plan={plan} listing={legacy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-thumbnail"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });

    await cleanup();
    await render(inSafeArea(<PlanExpressTile name="Digital Blueprint" plan={plan} listing={withCopy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-thumbnail"))).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });

    await cleanup();
    await render(inSafeArea(<PlanExpressTile name="Digital Blueprint" plan={plan} listing={legacy} onPress={jest.fn()} />));
    expect(imageSource(screen.getByTestId("sample-photo-thumbnail"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });
  });

  it("PrinterCard logo uses thumbUrl + thumbCacheKey and falls back to downloadUrl + fileId", async () => {
    const baseProps = {
      fulfilment: "pickup" as const,
      shopPrices: true,
      revealedOn: "accept" as const,
      onSend: jest.fn(),
      onClose: jest.fn(),
    };

    await render(<PrinterCard {...baseProps} card={printerCard({ logo: logoFixture("logo_1", true) })} />);
    expect(imageSource(screen.getByTestId("shop-mark-logo"))).toEqual({
      uri: "https://storage.example/logo_1_thumb.webp?sig=1",
      cacheKey: "logo_1:thumb-v1",
    });

    await cleanup();
    await render(<PrinterCard {...baseProps} card={printerCard({ logo: logoFixture("logo_2", false) })} />);
    expect(imageSource(screen.getByTestId("shop-mark-logo"))).toEqual({
      uri: "https://storage.example/logo_2_orig.png?sig=1",
      cacheKey: "logo_2",
    });
  });

  it("Accept-first shopOf and ShopInitials use logo.thumbUrl + logo.thumbCacheKey and fall back to downloadUrl + fileId", async () => {
    const orderWithCopy = { supplierId: "shop_1", shopName: "Sample Shop", logo: logoFixture("logo_order", true) };
    const cardWithLegacy = printerCard({ supplierId: "shop_1", name: "Sample Shop", logo: logoFixture("logo_card", false) });

    const fromOrder = shopOf("shop_1", { cards: [cardWithLegacy], place: null, sort: "nearest", deliveryMinimumMinor: null }, {}, orderWithCopy);
    expect(fromOrder.logoUrl).toBe("https://storage.example/logo_order_thumb.webp?sig=1");
    expect(fromOrder.logoCacheKey).toBe("logo_order:thumb-v1");

    const fromCard = shopOf("shop_1", { cards: [cardWithLegacy], place: null, sort: "nearest", deliveryMinimumMinor: null }, {}, null);
    expect(fromCard.logoUrl).toBe("https://storage.example/logo_card_orig.png?sig=1");
    expect(fromCard.logoCacheKey).toBe("logo_card");

    const view = await render(
      <ShopInitials shop={{ name: fromOrder.name, home: false, logoUrl: fromOrder.logoUrl, logoCacheKey: fromOrder.logoCacheKey }} />,
    );
    const drawn = expoImages(view.toJSON() as TreeNode | TreeNode[] | null);
    expect(drawn).toHaveLength(1);
    expect(imageSource(drawn[0])).toEqual({
      uri: "https://storage.example/logo_order_thumb.webp?sig=1",
      cacheKey: "logo_order:thumb-v1",
    });
  });

  it("ListingGallery uses mediumUrl for the main photo, thumbUrl for the strip, and falls back to downloadUrl + fileId", async () => {
    // Single-photo gallery
    await render(inSafeArea(<ListingGallery photos={[catalogPhoto(1, true)]} name="Glossy Flyers" />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/medium_1.webp?sig=1",
      cacheKey: "file_1:medium-v1",
    });

    await cleanup();
    await render(inSafeArea(<ListingGallery photos={[catalogPhoto(2, false)]} name="Glossy Flyers" />));
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });

    // Multi-photo gallery: main photo is medium, strip thumbnails are thumb
    await cleanup();
    const multiView = await render(
      inSafeArea(<ListingGallery photos={[catalogPhoto(1, true), catalogPhoto(2, false)]} name="Glossy Flyers" />),
    );
    expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
      uri: "https://storage.example/medium_1.webp?sig=1",
      cacheKey: "file_1:medium-v1",
    });
    const drawn = expoImages(multiView.toJSON() as TreeNode | TreeNode[] | null);
    const stripSources = drawn.slice(1).map((node) => imageSource(node));
    expect(stripSources).toEqual([
      { uri: "https://storage.example/thumb_1.webp?sig=1", cacheKey: "file_1:thumb-v1" },
      { uri: "https://storage.example/orig_2.jpg?sig=1", cacheKey: "file_2" },
    ]);
  });

  it("SamplePhotoViewer and ZoomablePhoto keep the original downloadUrl + fileId while reusing thumbs in the viewer strip", async () => {
    const viewerView = await render(
      inSafeArea(
        <SamplePhotoViewer
          photos={[
            {
              uri: "https://storage.example/orig_1.jpg?sig=1",
              fileId: "file_1",
              alt: "Sample 1",
              thumbUri: "https://storage.example/thumb_1.webp?sig=1",
              thumbCacheKey: "file_1:thumb-v1",
            },
            {
              uri: "https://storage.example/orig_2.jpg?sig=1",
              fileId: "file_2",
              alt: "Sample 2",
            },
          ]}
          index={0}
          open
          onClose={jest.fn()}
        />,
      ),
    );
    expect(imageSource(screen.getByTestId("sample-photo-viewer-image"))).toEqual({
      uri: "https://storage.example/orig_1.jpg?sig=1",
      cacheKey: "file_1",
    });
    const drawn = expoImages(viewerView.toJSON() as TreeNode | TreeNode[] | null);
    expect(drawn.slice(1).map((node) => imageSource(node))).toEqual([
      { uri: "https://storage.example/thumb_1.webp?sig=1", cacheKey: "file_1:thumb-v1" },
      { uri: "https://storage.example/orig_2.jpg?sig=1", cacheKey: "file_2" },
    ]);

    await cleanup();
    const zoomView = await render(
      <ZoomablePhoto
        uri="https://storage.example/orig_1.jpg?sig=1"
        fileId="file_1"
        alt="Sample 1"
        width={390}
        height={844}
        zoomed={false}
        onZoomChange={jest.fn()}
      />,
    );
    const zoomImages = expoImages(zoomView.toJSON() as TreeNode | TreeNode[] | null);
    expect(zoomImages).toHaveLength(1);
    expect(imageSource(zoomImages[0])).toEqual({
      uri: "https://storage.example/orig_1.jpg?sig=1",
      cacheKey: "file_1",
    });
  });
});
