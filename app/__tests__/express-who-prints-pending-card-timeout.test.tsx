import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { PREVIEW_STALLED, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const PREVIEW = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: "k".repeat(64), status: "pending" };
const pending = printerCard({ pricePending: true, quote: null, price: null });

// Review of #529: an open card must not hide that its price is not coming.
it("says the pages are taking longer, with Try again, over an open pending card", async () => {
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
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send order" }).props.accessibilityState).toMatchObject({ disabled: true });
});
