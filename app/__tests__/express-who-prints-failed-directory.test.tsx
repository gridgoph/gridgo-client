import { act, screen } from "@testing-library/react-native";

import { PrinterMap } from "@/components/express/PrinterMap";
import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { holdPrinterReads } from "@/test/heldPrinterReads";
import { renderScreen } from "@/test/renderScreen";
import { seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
// The map's own props: which pins the step hands it.
jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: jest.fn(() => null) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  readExpressPrinters: jest.fn(),
}));

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const LOCATIONS: api.ExpressPrinterLocation[] = [
  { supplierId: "public_shop", name: "Directory Print", printerType: "shop", barangay: null, location: { lat: 7.07, lng: 125.6, label: "Counter" }, availability: "open" },
];

const mapLocations = () => jest.mocked(PrinterMap).mock.calls.at(-1)?.[0].locations;

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep locations={LOCATIONS} />;
}

// UI review of #547: a failed search must not leave every pin saying "Checking…".
it("takes the directory's Checking… pins off the map once the search failed", async () => {
  const reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  expect(mapLocations()).toEqual(LOCATIONS);
  await act(async () => reads[0].reject(new api.ApiError(500, { error: "boom" })));
  expect(await screen.findByText("Printers not loaded")).toBeTruthy();
  expect(mapLocations()).toBeUndefined();
});
