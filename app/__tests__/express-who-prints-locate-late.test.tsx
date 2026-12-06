import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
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

// Review B2: Pick up, tap locate, choose Deliver while the phone looks. The
// late fix must not replace Deliver's saved drop-off, nor a late refusal put
// a pickup note on Deliver.
it("drops a locate answer that lands after the client switched to Deliver", async () => {
  let answer!: (result: DeviceLocationResult) => void;
  jest.mocked(requestCurrentLocation).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  const saved = useExpress.getState().place;
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  await act(async () => useExpress.getState().setFulfilment("delivery"));
  await act(async () => answer({ status: "ok", point: { lat: 7.08, lng: 125.62 } }));
  expect(useExpress.getState().place).toEqual(saved);
  expect(screen.queryByRole("alert")).toBeNull();
});
