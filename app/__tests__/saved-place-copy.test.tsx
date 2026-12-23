import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import SavedPlaceScreen from "@/app/saved-place";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";

const mockBack = jest.fn();
const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, dismissTo: mockDismissTo }),
  useLocalSearchParams: () => ({ addressId: "addr_home" }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(),
  saveAddress: jest.fn(),
}));

const home: api.ClientAddress = {
  id: "addr_home",
  label: "Home",
  addressLine: "12 Quimpo Blvd, Unit 3, Davao City (Side gate)",
  point: { lat: 7.0712, lng: 125.6101 },
  isDefault: true,
  version: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(api.listAddresses).mockResolvedValue([home]);
});

it("retries the requested address and leaves an unchanged default alone", async () => {
  jest.mocked(api.listAddresses).mockRejectedValueOnce(new Error("offline"));
  await renderScreen(<SavedPlaceScreen />);
  const retry = await screen.findByText("Try again");
  expect(screen.queryByLabelText("Street and building")).toBeNull();
  await fireEvent.press(retry);
  expect(await screen.findByDisplayValue("12 Quimpo Blvd, Unit 3")).toBeTruthy();
  expect(screen.getByDisplayValue("Side gate")).toBeTruthy();
  await fireEvent.press(screen.getByText("Done"));
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(api.saveAddress).not.toHaveBeenCalled();
});

it("never suggests creating a replacement for a place that is gone", async () => {
  jest.mocked(api.listAddresses).mockResolvedValueOnce([]);
  await renderScreen(<SavedPlaceScreen />);
  expect(await screen.findByText("This address is no longer in Saved Places.")).toBeTruthy();
  expect(screen.queryByText("Save this address")).toBeNull();
  expect(screen.queryByText("Save a copy")).toBeNull();
  expect(screen.queryByText("Try again")).toBeNull();
  await fireEvent.press(screen.getByText("View saved places"));
  expect(mockDismissTo).toHaveBeenCalledWith("/saved-places");
});

it("makes the create-only API explicit and sends all address parts for the copy", async () => {
  jest.mocked(api.saveAddress).mockResolvedValue({ ...home, id: "copy", label: "Studio", isDefault: false });
  await renderScreen(<SavedPlaceScreen />);
  await fireEvent.changeText(await screen.findByLabelText("Name this place"), "Studio");
  await fireEvent.press(screen.getByText("Save a copy"));
  await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
  expect(api.saveAddress).toHaveBeenCalledTimes(1);
  expect(api.saveAddress).toHaveBeenCalledWith({
    label: "Studio",
    addressLine: home.addressLine,
    point: { ...home.point, label: home.addressLine },
    isDefault: false,
  });
});
