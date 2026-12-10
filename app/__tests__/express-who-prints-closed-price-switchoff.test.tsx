import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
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

// Switch-off / no-fields compatibility: when the server sends legacy closed_now
// with no closedPrice, the map and card behave identically to before #597.
it("keeps the existing Closed pin and UnavailableCard when closed-price fields are absent", async () => {
  const open = printerCard({
    supplierId: "shop_open",
    name: "Sample Open Shop",
    price: { totalMinor: 4500, printedPages: 10, perPageMinor: 450, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4500, totalMinor: 4500 } as ExpressShop["quote"],
  });
  const legacyClosed = printerCard({
    supplierId: "shop_legacy_closed",
    name: "Sample Legacy Closed",
    catalogItemIds: [],
    isOpenNow: undefined,
    openStatus: undefined,
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_now",
    quote: null,
    price: null,
    nextOpeningAt: null,
    location: { lat: 7.072, lng: 125.612 },
  });

  const read = printersRead([open, legacyClosed]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [open] });
  await renderScreen(<PrinterStep />);

  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).not.toContain('"closedPrice":true');
  expect(html).toContain('"label":"Closed"');

  fireEvent(screen.getByTestId("printer-map"), "message", {
    nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_legacy_closed" }) },
  });

  expect(await screen.findByText("Sample Legacy Closed")).toBeTruthy();
  expect(screen.getByText("Closed now")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(screen.queryByText("You can order when it opens")).toBeNull();
});

it("keeps a busy open shop's 'N in line' count when closed-price fields are absent", async () => {
  const busy = printerCard({
    supplierId: "shop_busy",
    name: "Sample Busy Shop",
    distanceMeters: 300,
    walkingTimeMinutes: 4,
    isOpenNow: true,
    openStatus: "open",
    selectable: false,
    jobsAhead: 6,
    readyAt: new Date(Date.now() + 60_000).toISOString(),
    price: { totalMinor: 4500, printedPages: 10, perPageMinor: 450, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4500, totalMinor: 4500 } as ExpressShop["quote"],
  });

  const read = printersRead([busy]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [busy] });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("Sample Busy Shop")).toBeTruthy();
  expect(screen.getByText(/300 m · 4 min walk · 6 in line/)).toBeTruthy();
});
