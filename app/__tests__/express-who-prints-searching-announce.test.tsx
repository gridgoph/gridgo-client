import { AccessibilityInfo } from "react-native";
import { act, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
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

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

// gridgo-client#546: its own file, so no other tree hears the same store change.
it("tells a screen reader it is looking, then the result, once each", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  const reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  const priced = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });
  await act(async () => reads[0].resolve(printersRead([priced])));
  await screen.findByText("1 printer near you · prices are your total");
  expect(announce.mock.calls.map(([text]) => text)).toEqual([
    "Looking for printers near you…",
    "1 printer near you · prices are your total",
  ]);
  announce.mockRestore();
});
