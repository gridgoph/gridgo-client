import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { NO_FILTERS } from "@/lib/printerMap";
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

function makeRead() {
  const openVerified = printerCard({
    supplierId: "open_v",
    name: "Sample Open Verified",
    verificationLevel: "verified",
    price: { totalMinor: 4500, printedPages: 10, perPageMinor: 450, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4500, totalMinor: 4500 } as ExpressShop["quote"],
  });
  const closedVerified = printerCard({
    supplierId: "closed_v",
    name: "Sample Closed Verified",
    verificationLevel: "verified",
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_hours",
    closedPrice: true,
    nextOpeningAt: FUTURE_MON,
    price: { totalMinor: 3500, printedPages: 10, perPageMinor: 350, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 3500, totalMinor: 3500 } as ExpressShop["quote"],
    location: { lat: 7.072, lng: 125.612 },
  });
  const closedStarter = printerCard({
    supplierId: "closed_s",
    name: "Sample Closed Starter",
    verificationLevel: "starter",
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_hours",
    closedPrice: true,
    nextOpeningAt: FUTURE_MON,
    price: { totalMinor: 3000, printedPages: 10, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 3000, totalMinor: 3000 } as ExpressShop["quote"],
    location: { lat: 7.073, lng: 125.613 },
  });
  const onHold = printerCard({
    supplierId: "hold_1",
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
  return { openVerified, closedVerified, closedStarter, onHold, read: printersRead([openVerified, closedVerified, closedStarter, onHold]) };
}

// gridgo-api#597: Verified keeps verified closed_hours shops (greyed), Open now
// hides all closed shops, and Filters' "Show N printers" counts closed priced
// shops only while Open now is off.
it("counts closed priced shops in 'Show N printers' while Open now is off and excludes them when Open now is on", async () => {
  const { openVerified, read } = makeRead();
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [openVerified] });
  await renderScreen(<PrinterStep />);

  await fireEvent.press(screen.getByRole("button", { name: "Filters" }));
  // 1 open + 2 closed_hours = 3 (on_hold excluded).
  expect(await screen.findByRole("button", { name: "Show 3 printers" })).toBeTruthy();

  await fireEvent.press(screen.getAllByRole("checkbox", { name: "Open now" }).at(-1)!);
  // Open now drops closed_hours shops from the count -> 1 open shop only.
  expect(await screen.findByRole("button", { name: "Show 1 printer" })).toBeTruthy();
});

it("keeps verified closed_hours on the map under Verified filter", async () => {
  const { openVerified, read } = makeRead();
  seedWhoPrints({
    fulfilment: "pickup",
    printers: read,
    shops: [openVerified],
    printerFilters: { ...NO_FILTERS, verified: true },
  });
  await renderScreen(<PrinterStep />);

  const verifiedHtml = screen.getByTestId("printer-map").props.source.html as string;
  expect(verifiedHtml).toContain("Sample Open Verified");
  expect(verifiedHtml).toContain("Sample Closed Verified");
  expect(verifiedHtml).not.toContain("Sample Closed Starter");
});

it("hides all closed shops (closed_hours and on_hold) under Open now filter", async () => {
  const { openVerified, read } = makeRead();
  seedWhoPrints({
    fulfilment: "pickup",
    printers: read,
    shops: [openVerified],
    printerFilters: { ...NO_FILTERS, verified: true, openNow: true },
  });
  await renderScreen(<PrinterStep />);

  const openHtml = screen.getByTestId("printer-map").props.source.html as string;
  expect(openHtml).toContain("Sample Open Verified");
  expect(openHtml).not.toContain("Sample Closed Verified");
  expect(openHtml).not.toContain("Sample Closed Starter");
  expect(openHtml).not.toContain("Sample Hold Shop");
});
