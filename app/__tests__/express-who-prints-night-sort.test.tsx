import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// Night / all shops closed without opening timestamps: never show "Show 0 print shops" in Sort. One press in this file.
it("never shows 'Show 0 print shops' in Sort when nearby shops are closed", async () => {
  const closed = printerCard({
    supplierId: "shop_closed",
    expressAvailable: false,
    unavailableReason: "closed_now",
    selectable: false,
    isOpenNow: false,
    openStatus: "closed",
  });
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([closed]),
    shops: [],
  });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("Nearby shops are closed")).toBeTruthy();
  expect(screen.getByText("No shop near you is open for Express right now. Order the regular way to schedule it.")).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "Sort: Nearest" }));
  expect(await screen.findByText(/Nearby shops are closed\. No shop near you is open for Express right now\./)).toBeTruthy();
  expect(screen.queryByText(/Show 0 print/i)).toBeNull();
  expect(screen.getAllByRole("button", { name: "Order the regular way" }).length).toBeGreaterThanOrEqual(1);
});
