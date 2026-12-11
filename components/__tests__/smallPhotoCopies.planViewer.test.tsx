import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { PlanExpressRow } from "@/components/PlanExpressCard";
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

// One press in its own file (AGENTS.md): PlanExpressRow renders thumbUrl on the
// card, and expanding it opens PlanSampleViewer with the original downloadUrl.
it("opens PlanSampleViewer with the original photo when the plan card uses thumbUrl", async () => {
  const listing: CatalogItem = {
    id: "sci_plan",
    supplierId: "sup_1",
    supplierServiceId: "svc_1",
    categoryCode: "specialized_prototyping",
    subcategoryCode: "blue_print",
    name: "Digital Blueprint",
    description: null,
    basePriceMinor: 3500,
    fromPriceMinor: 3500,
    clientFromPriceMinor: 3850,
    effectivePriceMinor: null,
    pricingUnit: "per_page",
    packageQty: null,
    measurementKind: "none",
    measureUnit: null,
    minimumWidthMilli: null,
    minimumHeightMilli: null,
    minimumLengthMilli: null,
    minimumOrderQuantity: null,
    priceTiers: [],
    speedTiers: [],
    pricingBasis: "per_page",
    turnaroundMode: "override",
    turnaroundHours: 1,
    rush: null,
    acceptedFormats: [],
    photos: [
      {
        fileId: "file_plan",
        sortOrder: 0,
        altText: "Blueprint sample",
        url: "/catalog/media/file_plan",
        downloadUrl: "https://storage.example/orig_plan.jpg?sig=1",
        downloadUrlExpiresAt: "2999-01-01T00:00:00.000Z",
        thumbUrl: "https://storage.example/thumb_plan.webp?sig=1",
        thumbCacheKey: "file_plan:thumb-v1",
        mediumUrl: "https://storage.example/medium_plan.webp?sig=1",
        mediumCacheKey: "file_plan:medium-v1",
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
      <PlanExpressRow
        name="Digital Blueprint"
        plan={{ planType: "blue_ink", line: "Blue ink on white paper" }}
        listing={listing}
        onPress={jest.fn()}
      />
    </SafeAreaProvider>,
  );

  expect(imageSource(screen.getByTestId("sample-photo-thumbnail"))).toEqual({
    uri: "https://storage.example/thumb_plan.webp?sig=1",
    cacheKey: "file_plan:thumb-v1",
  });

  await fireEvent.press(screen.getByTestId("plan-express-expand"));

  expect(await screen.findByTestId("plan-sample-viewer")).toBeTruthy();
  expect(imageSource(screen.getByTestId("plan-sample-image"))).toEqual({
    uri: "https://storage.example/orig_plan.jpg?sig=1",
  });
  await view.unmount();
});
