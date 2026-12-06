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

// Confirmation of review B2: nor does a refusal, on the map or when it is back.
it("drops a refusal that lands while another screen is on top", async () => {
  let answer!: (result: DeviceLocationResult) => void;
  jest.mocked(requestCurrentLocation).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  const saved = useExpress.getState().place;
  const view = await renderScreen(<PrinterStep focused />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  await view.rerender(<PrinterStep focused={false} />);
  await act(async () => answer({ status: "denied", message: LOCATION_DENIED }));
  await view.rerender(<PrinterStep focused />);
  await expect(screen.findByText(/Location is off/, {}, { timeout: 600 })).rejects.toThrow();
  expect(useExpress.getState().place).toEqual(saved);
});
