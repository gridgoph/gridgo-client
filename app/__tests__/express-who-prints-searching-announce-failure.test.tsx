import { AccessibilityInfo } from "react-native";
import { act, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { holdPrinterReads } from "@/test/heldPrinterReads";
import { renderScreen } from "@/test/renderScreen";
import { seedWhoPrints } from "@/test/whoPrintsFixtures";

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
// Review of #547: a failed search is said too, not only a count.
it("tells a screen reader the search failed, with why", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  const reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].reject(new api.ApiError(500, { error: "boom" })));
  await screen.findByText("Printers not loaded");
  const said = announce.mock.calls.map(([text]) => text);
  expect(said).toHaveLength(2);
  expect(said[0]).toBe("Looking for printers near you…");
  expect(said[1]).toMatch(/^Printers not loaded\. \S/);
  announce.mockRestore();
});
