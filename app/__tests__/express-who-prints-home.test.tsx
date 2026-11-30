import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { resetBarangayAreas } from "@/store/barangayAreas";
import { usePlatformSettings } from "@/store/platformSettings";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-api#412 / 1A336F51: a home printer is its barangay, never a pin or a street. One tap.
it("a home printer's card shows its barangay, a rounded distance and the fee lines, never a street", async () => {
  resetBarangayAreas({ "Brgy. Sample Hills": { lat: 7.05, lng: 125.58 } });
  usePlatformSettings.setState({ settings: { serviceFeeVisibleToClient: true } as never });
  const home = printerCard({
    supplierId: "home_1",
    name: "Sample Hills",
    printerType: "home",
    location: null,
    barangay: "Sample Hills",
    distanceApproximate: true,
    distanceMeters: 1000,
    rating: { average: 4.9, count: 11 },
    paymentMethods: ["qr_ph"],
    readyAt: null,
    price: { totalMinor: 2900, printedPages: 12, perPageMinor: 200, perPageMixed: false },
    quote: {
      clientItemSubtotalMinor: 2900,
      totalMinor: 2900,
      printingMinor: 2400,
      gridgoFeeMinor: 500,
      gridgoFeeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "minimum" },
    } as ExpressShop["quote"],
  });
  const read = printersRead([home]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "home_1" }) } });
  expect(await screen.findByText("Home printer")).toBeTruthy();
  expect(screen.getByText("Brgy. Sample Hills · about 1 km")).toBeTruthy();
  expect(screen.getByText("QR Ph only")).toBeTruthy();
  expect(screen.getByText("Verified home")).toBeTruthy();
  expect(screen.getByText("12 pages × ₱2")).toBeTruthy();
  expect(screen.getByText("GRIDGO fee · minimum")).toBeTruthy();
  expect(screen.getByText("Total · pick up")).toBeTruthy();
  expect(screen.getByText(/^This printer works from home\. You see the pickup point/)).toBeTruthy();
  expect(screen.queryByText(/Sample Print|Street/)).toBeNull();
});
