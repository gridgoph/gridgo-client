import { AccessibilityInfo } from "react-native";
import { act, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { printerQuery, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  // The read for this place is still out.
  readExpressPrinters: jest.fn(() => new Promise(() => undefined)),
}));

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const ONE = [printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } })];

function queryFor(place: typeof HOME) {
  return printerQuery({ ...useExpress.getState(), place, fulfilment: "pickup" });
}

// gridgo-client#546: its own file, so no earlier tree hears the same store change.
it("tells a screen reader it is looking, then the result, once each", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null, printersLoading: true });
  await renderScreen(<PrinterStep />);
  const read = printersRead(ONE);
  await act(async () => useExpress.setState({ printers: read, shops: read.shops, printersLoading: false, printersQuery: queryFor(HOME) }));
  await screen.findByText("1 printer near you · prices are your total");
  expect(announce.mock.calls.map(([text]) => text)).toEqual([
    "Looking for printers near you…",
    "1 printer near you · prices are your total",
  ]);
  announce.mockRestore();
});
