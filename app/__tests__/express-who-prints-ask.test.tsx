import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { NO_FILTERS } from "@/lib/printerMap";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-api#530: the map draws Ask price pins only when GRIDGO sends them,
// only where GRIDGO lets one be picked, and narrows them with the map's filters.
// Server-shaped pins: no listing, no instant price, not selectable.
const askPin = (overrides: Partial<ExpressShop> = {}) =>
  printerCard({ supplierId: "ask_1", name: "Bajada Copy Centre", catalogItemIds: [], askPrice: true, expressAvailable: false, selectable: false, quote: null, ...overrides });

/** A map read where only shops with no price yet can take the job. */
function seedOnlyAsk(pins: ExpressShop[], overrides: Partial<ReturnType<typeof useExpress.getState>> = {}) {
  const read = printersRead(pins);
  seedWhoPrints({ printers: read, shops: [], fulfilment: "pickup", ...overrides });
}

it("asks the client to ask a shop when only unpriced shops can take it", async () => {
  seedOnlyAsk([askPin(), askPin({ supplierId: "ask_2", name: "Matina Print Stop" })]);
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Ask a shop for its price")).toBeTruthy();
  expect(screen.getByText("2 shops print this but have no price yet. Tap a pin to ask one.")).toBeTruthy();
});

it("tells the client, under the priced printers, how many more shops can be asked", async () => {
  const priced = printerCard({ supplierId: "shop_1" });
  seedWhoPrints({ printers: printersRead([priced, askPin()]), shops: [priced], fulfilment: "pickup" });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("+1 shop you can ask for a price")).toBeTruthy();
});

it("draws nothing of Ask price when GRIDGO sends no Ask pins", async () => {
  seedOnlyAsk([]);
  await renderScreen(<PrinterStep />);
  expect(screen.queryByText("Ask a shop for its price")).toBeNull();
  expect(screen.queryByText(/no price yet/)).toBeNull();
});

it("says the filters hide every printer when they hide the Ask pins too", async () => {
  seedOnlyAsk([askPin({ verificationLevel: "starter" })], { printerFilters: { ...NO_FILTERS, verified: true } });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("No printer matches your filters")).toBeTruthy();
  expect(screen.queryByText("Ask a shop for its price")).toBeNull();
});

it("offers no Ask pin on a waiting request's own map, where GRIDGO refuses one", async () => {
  seedOnlyAsk([askPin()], { rerouteFor: { orderId: "order_1", requestId: "order_1" } });
  await renderScreen(<PrinterStep />);
  expect(screen.queryByText("Ask a shop for its price")).toBeNull();
});

it("offers Ask pins on a price discussion's own map", async () => {
  seedOnlyAsk([askPin()], { rerouteFor: { orderId: "order_1", requestId: "order_1", scoped: true } });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Ask a shop for its price")).toBeTruthy();
  expect(screen.getByText("1 shop prints this but has no price yet. Tap its pin to ask it.")).toBeTruthy();
});
