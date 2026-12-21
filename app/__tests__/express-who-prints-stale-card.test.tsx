import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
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
const PRICED = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });
const ASKED = printerCard({ supplierId: "shop_ask", name: "Ask Print", askPrice: true, price: null, quote: null });

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

let reads: ReturnType<typeof holdPrinterReads>;
beforeEach(() => {
  jest.clearAllMocks();
  reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
});

async function openCard(id: string) {
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id }) } });
}

// Review of #547: a card opened at one place must not send the order once another place is being read.
it("closes an open printer card when the place changes, and never goes on to Pay with it", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].resolve(printersRead([PRICED])));
  await openCard("shop_1");
  expect(await screen.findByText("Review order")).toBeTruthy();

  await act(async () => useExpress.getState().setPlace(OFFICE));
  expect(await screen.findByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText("Review order")).toBeNull();
  expect(useExpress.getState()).toMatchObject({ step: "printer", supplierId: null });

  // The new place's answer lists the same shop: its card stays closed until it is tapped again.
  await act(async () => reads[1].resolve(printersRead([PRICED])));
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();
  expect(screen.queryByText("Review order")).toBeNull();
});

it("closes an open Ask price card when the place changes", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].resolve(printersRead([PRICED, ASKED])));
  await openCard("shop_ask");
  expect(await screen.findByText("Ask this shop")).toBeTruthy();

  await act(async () => useExpress.getState().setPlace(OFFICE));
  expect(await screen.findByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText("Ask this shop")).toBeNull();
});
