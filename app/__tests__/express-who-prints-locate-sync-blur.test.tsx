import { act, fireEvent, screen } from "@testing-library/react-native";

import { cancelPrinterLocate, PrinterStep } from "@/components/express/PrinterStep";
import { requestCurrentLocation, type DeviceLocationResult } from "@/lib/deviceLocation";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printersRead, printerCard, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));
jest.mock("@/lib/deviceLocation", () => ({
  ...jest.requireActual("@/lib/deviceLocation"),
  requestCurrentLocation: jest.fn(),
}));

// Third confirmation of review B2: navigation blur (Alerts opened on top)
// cancels the attempt in the same call, before the map hears of it.
it("drops a fix whose continuation runs after the route lost focus, before any effect", async () => {
  let answer!: (result: DeviceLocationResult) => void;
  jest.mocked(requestCurrentLocation).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  const saved = useExpress.getState().place;
  await renderScreen(<PrinterStep focused />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  await act(async () => undefined);
  answer({ status: "ok", point: { lat: 7.08, lng: 125.62 } });
  // What the Express route runs on blur.
  cancelPrinterLocate();
  await Promise.resolve();
  await Promise.resolve();
  expect(useExpress.getState().place).toEqual(saved);
  await act(async () => undefined);
  expect(useExpress.getState().place).toEqual(saved);
});
