import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { retryPrinters, useExpress } from "@/store/express";
import { holdPrinterReads } from "@/test/heldPrinterReads";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  readExpressPrinters: jest.fn(),
}));

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const OFFICE = { lat: 7.1, lng: 125.63, label: "Office", addressId: "addr_2" };
const priced = (supplierId: string, name: string) =>
  printerCard({ supplierId, name, price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });
const ONE = [priced("shop_1", "Corner Print")];
const TWO = [priced("shop_2", "Office Print"), priced("shop_3", "Tower Print")];

/** The Express route's printer step: the route's own read hook over the real step and store. */
function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

let reads: ReturnType<typeof holdPrinterReads>;
beforeEach(() => {
  jest.clearAllMocks();
  reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
});

function mapModel(): string {
  return screen.getByTestId("printer-map").props.source.html as string;
}

/** Answer read `index` and let the screen settle. */
async function answer(index: number, shops: api.ExpressShop[]) {
  await act(async () => reads[index].resolve(printersRead(shops)));
}

// gridgo-client#546 (2F759A08): the first read had not answered and the sheet
// read "0 printers near you · prices are your total" over an empty map.
it("says it is looking for printers, never 0 printers, until the first read answers", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  expect(screen.getByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText(/^0 printers/)).toBeNull();
  expect(mapModel()).toContain('"searching":true');
  // The route owns the read: one request, not one from the route and one from the step.
  expect(api.readExpressPrinters).toHaveBeenCalledTimes(1);
  await answer(0, ONE);
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();
});

it("says what it is looking for under Deliver and for shop-priced A3", async () => {
  seedWhoPrints({ fulfilment: "delivery", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  expect(screen.getByText("Looking for printers that deliver to you…")).toBeTruthy();
  await act(async () => useExpress.setState({ fulfilment: "pickup", prints: useExpress.getState().prints.map((print) => ({ ...print, paper: "a3" })) }));
  expect(await screen.findByText("Looking for shops that print A3…")).toBeTruthy();
});

it("holds the count back while a new place is read, drops the old read, and shows the new answer", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await answer(0, ONE);
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();

  await act(async () => useExpress.getState().setPlace(OFFICE));
  expect(await screen.findByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText(/printers? near you ·/)).toBeNull();
  expect(reads).toHaveLength(2);
  expect(reads[1].body.location).toEqual({ lat: OFFICE.lat, lng: OFFICE.lng });

  await answer(1, TWO);
  expect(await screen.findByText("2 printers near you · prices are your total")).toBeTruthy();
});

it("says a real zero as a result, with its own help", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await answer(0, []);
  expect(await screen.findByText("No printer can take these files right now")).toBeTruthy();
  expect(screen.queryByText(/Looking for printers/)).toBeNull();
});

it("says a failed read for a new place with Try again, never the old count", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await answer(0, ONE);
  await act(async () => useExpress.getState().setPlace(OFFICE));
  await act(async () => reads[1].reject(new api.ApiError(500, { error: "boom" })));
  expect(await screen.findByText("Printers not loaded")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByText(/printers? near you ·/)).toBeNull();
});

// Review of #547: a read of the same place (back from Pay, Try again) is not an answer yet.
it("says the kept list is being updated, then that it was not, with Try again over the kept list", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await answer(0, ONE);
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();

  await act(async () => void retryPrinters());
  expect(await screen.findByText("Updating printers near you…")).toBeTruthy();
  expect(screen.queryByText(/printers? near you ·/)).toBeNull();

  await act(async () => reads[1].reject(new api.ApiError(500, { error: "boom" })));
  expect(await screen.findByText("Printers not updated")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  // The list it kept is still this place's.
  expect(useExpress.getState().shops?.map((card) => card.supplierId)).toEqual(["shop_1"]);
});

it("shows the count again once the same place's read answers", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await answer(0, ONE);
  await act(async () => void retryPrinters());
  await answer(1, TWO);
  expect(await screen.findByText("2 printers near you · prices are your total")).toBeTruthy();
});

// The only press in this file, so it goes last (see "Running and testing" in AGENTS.md).
it("reads the printers again from Try again, and shows what that read found", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].reject(new api.ApiError(500, { error: "boom" })));
  fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
  expect(api.readExpressPrinters).toHaveBeenCalledTimes(2);
  await answer(1, ONE);
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();
});
