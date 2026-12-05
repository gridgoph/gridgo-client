import { act, fireEvent, screen } from "@testing-library/react-native";

import { PlaceSheet } from "@/components/express/PaySheets";
import * as api from "@/lib/api";
import * as deviceLocation from "@/lib/deviceLocation";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn() }));

const HOME = { id: "addr_1", label: "Home", addressLine: "City Hall, San Pedro St", isDefault: true, point: { lat: 7.06, lng: 125.6 } };

// Review of #543: a "Use my location" answer that lands after the client
// picked a saved place wrote My location over it. Two presses: the only test here.
it("keeps the saved place chosen while the phone was still finding the location", async () => {
  useExpress.getState().reset();
  useExpress.setState({ fulfilment: "pickup" });
  jest.mocked(api.listAddresses).mockResolvedValue([HOME] as never);
  let answer: (value: deviceLocation.DeviceLocationResult) => void = () => undefined;
  jest.spyOn(deviceLocation, "requestCurrentLocation").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const onClose = jest.fn();
  await renderScreen(<PlaceSheet open onClose={onClose} />);

  await fireEvent.press(await screen.findByText("Use my location"));
  await fireEvent.press(await screen.findByText("Home"));
  await act(async () => answer({ status: "ok", point: { lat: 7.07, lng: 125.61 } }));

  expect(useExpress.getState().place).toEqual({ lat: 7.06, lng: 125.6, label: "City Hall, San Pedro St", addressId: "addr_1" });
});
