import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { printerQuery, retryPrinters, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  // The read for this place is still out.
  readExpressPrinters: jest.fn(() => new Promise(() => undefined)),
}));
jest.mock("@/store/express", () => ({
  ...jest.requireActual("@/store/express"),
  retryPrinters: jest.fn(async () => undefined),
}));

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const OFFICE = { lat: 7.1, lng: 125.63, label: "Office", addressId: "addr_2" };
const ONE = [printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } })];

/** The query a read for `place` under Pick up answers. */
function queryFor(place: typeof HOME, fulfilment: "pickup" | "delivery" = "pickup") {
  return printerQuery({ ...useExpress.getState(), place, fulfilment });
}

function mapModel(): string {
  return screen.getByTestId("printer-map").props.source.html as string;
}

// gridgo-client#546 (2F759A08): the first read had not answered and the sheet
// read "0 printers near you · prices are your total" over an empty map.
it("says it is looking for printers, never 0 printers, before the first read answers", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null, printersLoading: false });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText(/^0 printers/)).toBeNull();
  expect(mapModel()).toContain('"searching":true');
  // Nothing was out: looking asks for this place's printers itself.
  expect(api.readExpressPrinters).toHaveBeenCalledTimes(1);
});

it("says what it is looking for under Deliver and for shop-priced A3", async () => {
  seedWhoPrints({ fulfilment: "delivery", place: HOME, printers: null, shops: null, printersLoading: true });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Looking for printers that deliver to you…")).toBeTruthy();
  await act(async () => useExpress.setState({ fulfilment: "pickup", prints: useExpress.getState().prints.map((print) => ({ ...print, paper: "a3" })) }));
  expect(await screen.findByText("Looking for shops that print A3…")).toBeTruthy();
});

it("dims the last place's printers, and holds their count back, while the new place is read", async () => {
  const read = printersRead(ONE);
  seedWhoPrints({ fulfilment: "pickup", place: OFFICE, printers: read, shops: read.shops, printersLoading: true });
  useExpress.setState({ printersQuery: queryFor(HOME) });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText(/printer near you ·/)).toBeNull();
  // The old pins stay, dimmed, so the map never flashes empty.
  expect(mapModel()).toContain("Corner Print");
  expect(mapModel()).toContain('"searching":true');
});

it("shows the count and the pins once the read for this place answers", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null, printersLoading: true });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Looking for printers near you…")).toBeTruthy();
  const read = printersRead(ONE);
  await act(async () => useExpress.setState({ printers: read, shops: read.shops, printersLoading: false, printersQuery: queryFor(HOME) }));
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();
  expect(screen.queryByText("Looking for printers near you…")).toBeNull();
});

it("says a real zero as a result, with its own help", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: printersRead([]), shops: [], printersLoading: false });
  useExpress.setState({ printersQuery: queryFor(HOME) });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("No printer can take these files right now")).toBeTruthy();
  expect(screen.queryByText(/Looking for printers/)).toBeNull();
});

it("keeps the count while the same place is read again", async () => {
  const read = printersRead(ONE);
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: read, shops: read.shops, printersLoading: true });
  useExpress.setState({ printersQuery: queryFor(HOME) });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("1 printer near you · prices are your total")).toBeTruthy();
  expect(screen.queryByText(/Looking for printers/)).toBeNull();
});

it("says a failed read for a new place with Try again, never the old count", async () => {
  const read = printersRead(ONE);
  seedWhoPrints({ fulfilment: "pickup", place: OFFICE, printers: read, shops: read.shops, printersLoading: false, shopsError: "Printers could not load. Try again." });
  useExpress.setState({ printersQuery: queryFor(HOME) });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Printers not loaded")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByText(/printer near you ·/)).toBeNull();
});

// The only press in this file, so it goes last (see "Running and testing" in AGENTS.md).
it("reads the printers again from Try again", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null, printersLoading: false, shopsError: "Printers could not load. Try again." });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(retryPrinters).toHaveBeenCalled();
});
