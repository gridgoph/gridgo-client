import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { CategorySampleCard } from "@/components/CategorySample";
import type { CatalogItem } from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { imageSource } from "@/test/imageSource";

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeEach(() => {
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt({
    issueWindowHours: 24,
    serviceFeeRateBps: 1000,
    deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
  });
});

// One press in its own file (AGENTS.md): tapping a tile that renders thumbUrl
// still opens the full-screen loupe with the original downloadUrl and fileId.
it("opens the full-screen loupe with the original photo when a thumbnail tile is tapped", async () => {
  const listing: CatalogItem = {
    id: "sci_1",
    supplierId: "sup_1",
    supplierServiceId: "svc_1",
    categoryCode: "marketing_collateral",
    subcategoryCode: "flyers",
    name: "Flyers",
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
    photos: [
      {
        fileId: "file_1",
        sortOrder: 0,
        altText: "Glossy flyer",
        url: "/catalog/media/file_1",
        downloadUrl: "https://storage.example/orig_1.jpg?sig=1",
        downloadUrlExpiresAt: "2999-01-01T00:00:00.000Z",
        thumbUrl: "https://storage.example/thumb_1.webp?sig=1",
        thumbCacheKey: "file_1:thumb-v1",
        mediumUrl: "https://storage.example/medium_1.webp?sig=1",
        mediumCacheKey: "file_1:medium-v1",
        hasSmallCopy: true,
      },
    ],
    prepSteps: [],
    optionGroups: [],
    version: 1,
    serviceVersion: 1,
  };

  const view = await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <CategorySampleCard
        subcategory={{ code: "flyers", name: "Flyers", examples: "Single sheets", productFamilyIds: [] }}
        listing={listing}
        onPress={jest.fn()}
      />
    </SafeAreaProvider>,
  );

  expect(imageSource(screen.getByTestId("sample-photo-image"))).toEqual({
    uri: "https://storage.example/thumb_1.webp?sig=1",
    cacheKey: "file_1:thumb-v1",
  });

  await fireEvent.press(screen.getByLabelText("Open Glossy flyer larger"));

  expect(await screen.findByTestId("sample-photo-viewer")).toBeTruthy();
  expect(imageSource(screen.getByTestId("sample-photo-viewer-image"))).toEqual({
    uri: "https://storage.example/orig_1.jpg?sig=1",
    cacheKey: "file_1",
  });
  await view.unmount();
});
