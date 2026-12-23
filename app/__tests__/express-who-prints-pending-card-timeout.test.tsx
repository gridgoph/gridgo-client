import { act, fireEvent, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { getShopRatings } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { parseShopRatings } from "@/lib/shopRatings";
import { PREVIEW_STALLED, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getShopRatings: jest.fn(),
}));

const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const PREVIEW = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: "k".repeat(64), status: "pending" };
const pending = printerCard({ pricePending: true, quote: null, price: null });

// Review of #529: an open card must not hide that its price is not coming.
it("shows and announces the same warning over an open pending card", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  seedWhoPrints({
    fulfilment: "pickup",
    printVersion: 2,
    prints: [PRINT],
    previews: { [specKey(PRINT)]: PREVIEW },
    printers: { ...printersRead([pending]), pricesPending: true },
    shops: [pending],
  });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_1" }) } });
  expect(await screen.findByText("Finding price…")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

  // Every poll answered pending.
  await act(async () => useExpress.setState({ previewError: PREVIEW_STALLED }));
  expect(await screen.findByText(PREVIEW_STALLED)).toBeTruthy();
  expect(announce).toHaveBeenCalledWith(PREVIEW_STALLED);
  announce.mockRestore();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Review order" }).props.accessibilityState).toMatchObject({ disabled: true });
});

it("keeps another shop's pending price warning off the priced shop's ratings", async () => {
  jest.mocked(getShopRatings).mockResolvedValue(parseShopRatings({ summary: { average: 4.8, count: 32, starBars: [], jobsAhead: 0 } }));
  const priced = printerCard({
    supplierId: "shop_2",
    name: "Second Print",
    rating: { average: 4.8, count: 32 },
    price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false },
  });
  seedWhoPrints({
    fulfilment: "pickup",
    printVersion: 2,
    prints: [PRINT],
    previews: { [specKey(PRINT)]: PREVIEW },
    printers: { ...printersRead([pending, priced]), pricesPending: true },
    shops: [pending, priced],
  });
  await renderScreen(<PrinterStep />);
  await fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_2" }) } });
  await fireEvent.press(await screen.findByRole("button", { name: "4.8 stars, 32 ratings. See ratings" }));
  expect(await screen.findByText("32 ratings")).toBeTruthy();
  await act(async () => useExpress.setState({ previewError: PREVIEW_STALLED }));
  expect(screen.queryByText(PREVIEW_STALLED)).toBeNull();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});
