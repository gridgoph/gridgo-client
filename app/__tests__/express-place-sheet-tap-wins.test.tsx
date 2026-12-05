import { act, fireEvent, screen } from "@testing-library/react-native";

import { PlaceSheet } from "@/components/express/PaySheets";
import * as api from "@/lib/api";
import * as deviceLocation from "@/lib/deviceLocation";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn() }));

const HOME = { id: "addr_1", label: "Home", addressLine: "City Hall, San Pedro St", isDefault: true, point: { lat: 7.06, lng: 125.6 } };
const SAVED = { lat: 7.06, lng: 125.6, label: "City Hall, San Pedro St", addressId: "addr_1" };
const TAPPED = { lat: 7.12, lng: 125.63, label: "My location", addressId: null, measured: true };

async function tapUseMyLocation() {
  useExpress.getState().reset();
  useExpress.setState({ fulfilment: "pickup" });
  jest.mocked(api.listAddresses).mockResolvedValue([HOME] as never);
  let answer: (value: deviceLocation.DeviceLocationResult) => void = () => undefined;
  jest.spyOn(deviceLocation, "requestCurrentLocation").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await renderScreen(<PlaceSheet open onClose={jest.fn()} />);
  await fireEvent.press(await screen.findByText("Use my location"));
  return () => act(async () => answer({ status: "ok", point: { lat: 7.12, lng: 125.63 } }));
}

// Re-review of #543: the client's tap outranks a default that lands while the
// phone is still answering (lib/expressPlace.ts).
it("keeps the tapped location when the saved fallback landed first", async () => {
  const answer = await tapUseMyLocation();
  await act(async () => useExpress.getState().adoptDefaultPlace(SAVED));
  await answer();
  expect(useExpress.getState().place).toEqual(TAPPED);
  expect(useExpress.getState().placeSource).toBe("chosen");
});

it("keeps the tapped location when the automatic location landed first", async () => {
  const answer = await tapUseMyLocation();
  await act(async () => useExpress.getState().adoptDefaultPlace({ lat: 7.07, lng: 125.61, label: "My location", addressId: null, measured: true }));
  await answer();
  expect(useExpress.getState().place).toEqual(TAPPED);
});

it("and a default landing after the tap does not replace it", async () => {
  const answer = await tapUseMyLocation();
  await answer();
  await act(async () => useExpress.getState().adoptDefaultPlace(SAVED));
  expect(useExpress.getState().place).toEqual(TAPPED);
});
