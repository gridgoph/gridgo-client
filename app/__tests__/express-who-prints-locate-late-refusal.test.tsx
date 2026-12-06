import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { LOCATION_DENIED, requestCurrentLocation, type DeviceLocationResult } from "@/lib/deviceLocation";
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

// Review B2: a refusal that lands after Deliver was chosen is Pick up's, not Deliver's.
it("puts no pickup locate note on Deliver when the refusal lands late", async () => {
  let answer!: (result: DeviceLocationResult) => void;
  jest.mocked(requestCurrentLocation).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  await act(async () => useExpress.getState().setFulfilment("delivery"));
  await act(async () => answer({ status: "denied", message: LOCATION_DENIED }));
  // A late note would arrive on a later render, so give it time to.
  await expect(screen.findByText(/Location is off/, {}, { timeout: 600 })).rejects.toThrow();
});
