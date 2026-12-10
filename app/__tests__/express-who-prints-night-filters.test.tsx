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

// Night / all shops closed: never show "Show 0 printers" in Filters. One press in this file.
it("names nearby closed shops and earliest opening, and never shows 'Show 0 printers' in Filters", async () => {
  const later = new Date(Date.now() + 10 * 3_600_000).toISOString();
  const sooner = new Date(Date.now() + 9 * 3_600_000).toISOString();
  const closed = (supplierId: string, nextOpeningAt: string) =>
    printerCard({
      supplierId,
      expressAvailable: false,
      unavailableReason: "closed_now",
      selectable: false,
      isOpenNow: false,
      openStatus: "closed",
      nextOpeningAt,
    });
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([closed("shop_a", later), closed("shop_b", sooner)]),
    shops: [],
  });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("Nearby shops are closed")).toBeTruthy();
  expect(screen.getByText(/^First shop opens .+\. Order the regular way to schedule it\.$/)).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "Filters" }));
  expect(await screen.findByText("No open shop prices right now.")).toBeTruthy();
  expect(screen.queryByText(/Show 0 printer/i)).toBeNull();
  expect(screen.getAllByRole("button", { name: "Order the regular way" }).length).toBeGreaterThanOrEqual(1);
});
