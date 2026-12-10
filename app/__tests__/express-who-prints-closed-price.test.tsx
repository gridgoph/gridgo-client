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

const FUTURE_MON = "2099-01-05T00:00:00.000Z";

// gridgo-api#597: tapping a closed_hours pin opens its greyed priced card with
// opening time, "You can order when it opens", and "Order the regular way", while
// on_hold shops stay unpriced "Closed".
it("pins closed_hours with greyed total and moon, opens ClosedPriceCard, and keeps on_hold unpriced", async () => {
  const open = printerCard({
    supplierId: "shop_open",
    name: "Sample Open Shop",
    price: { totalMinor: 4500, printedPages: 10, perPageMinor: 450, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4500, totalMinor: 4500 } as ExpressShop["quote"],
  });
  const closedHours = printerCard({
    supplierId: "shop_closed_hours",
    name: "Sample Closed Hours Shop",
    distanceMeters: 250,
    walkingTimeMinutes: 3,
    jobsAhead: 1,
    readyAt: null,
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_hours",
    closedPrice: true,
    nextOpeningAt: FUTURE_MON,
    verificationLevel: "verified",
    price: { totalMinor: 3500, printedPages: 10, perPageMinor: 350, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 3500, totalMinor: 3500 } as ExpressShop["quote"],
    location: { lat: 7.072, lng: 125.612 },
  });
  const onHold = printerCard({
    supplierId: "shop_on_hold",
    name: "Sample Hold Shop",
    catalogItemIds: [],
    isOpenNow: undefined,
    openStatus: undefined,
    selectable: false,
    expressAvailable: false,
    unavailableReason: "on_hold",
    quote: null,
    price: null,
    location: { lat: 7.074, lng: 125.614 },
  });

  const read = printersRead([open, closedHours, onHold]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [open] });
  await renderScreen(<PrinterStep />);

  // Open shop count excludes closed shops.
  expect(screen.getByText("1 printer near you · prices are your total")).toBeTruthy();

  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain('"closedPrice":true');
  expect(html).toContain('"label":"₱35"');
  expect(html).toContain('"label":"Closed"');

  fireEvent(screen.getByTestId("printer-map"), "message", {
    nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_closed_hours" }) },
  });

  expect(await screen.findByText("Sample Closed Hours Shop")).toBeTruthy();
  expect(screen.getByText("250 m · 3 min walk")).toBeTruthy();
  expect(screen.getByText(/^Closed today · Opens Mon, Jan 5, 8:00 AM$/)).toBeTruthy();
  expect(screen.getByText("₱35")).toBeTruthy();
  expect(screen.getByText("You can order when it opens")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Send order|Knock/i })).toBeNull();
});
