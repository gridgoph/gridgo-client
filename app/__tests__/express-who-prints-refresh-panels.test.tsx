import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { retryPrinters } from "@/store/express";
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
const PRICED = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });
const PENDING = printerCard({ pricePending: true, price: null, quote: null });

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

let reads: ReturnType<typeof holdPrinterReads>;
beforeEach(() => {
  jest.clearAllMocks();
  reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
});

async function answeredThenRefreshing(shops = [PRICED], pricesPending = false) {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].resolve({ ...printersRead(shops), ...(pricesPending ? { pricesPending: true, pendingPreviews: [] } : {}) }));
  await act(async () => void retryPrinters());
}

// Re-review of #547: the list kept during a refresh is not an answer to count.
it("says the list is being updated even while its prices were still coming", async () => {
  await answeredThenRefreshing([PENDING], true);
  expect(await screen.findByText("Updating printers near you…")).toBeTruthy();
  expect(screen.queryByText(/finding prices/)).toBeNull();
});

it("offers Sort with no count while the same place is read again", async () => {
  await answeredThenRefreshing();
  fireEvent.press(screen.getByRole("button", { name: "Sort: Nearest" }));
  expect(await screen.findByText("Show print shops")).toBeTruthy();
  expect(screen.queryByText(/Show \d+ print/)).toBeNull();
});

it("offers Filters with no count or price after the same place's read failed", async () => {
  await answeredThenRefreshing();
  await act(async () => reads[1].reject(new api.ApiError(500, { error: "boom" })));
  await screen.findByText("Printers not updated");
  fireEvent.press(screen.getByRole("button", { name: "Filters" }));
  expect(await screen.findByText("Show printers")).toBeTruthy();
  expect(screen.getByText("Prices show once GRIDGO has found the printers.")).toBeTruthy();
});
