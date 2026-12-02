import type { ReactElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import SavedPlaceScreen from "@/app/saved-place";
import * as api from "@/lib/api";
import { reverseNominatim } from "@/lib/geocode";
import { useExpress } from "@/store/express";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => ({ lat: "7.0712", lng: "125.6101", for: "express" }),
}));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, listAddresses: jest.fn(async () => []), saveAddress: jest.fn() };
});
jest.mock("@/lib/geocode", () => ({
  ...jest.requireActual("@/lib/geocode"),
  reverseNominatim: jest.fn(),
}));

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

// gridgo-client#499: a spot long-pressed on the Express map while delivering
// is pinned here, named, saved, and becomes the order's place.
it("pins the pressed spot and hands the saved place back to Express", async () => {
  jest.mocked(reverseNominatim).mockResolvedValue({
    status: "ok",
    suggestion: {
      id: "osm_1",
      label: "Roxas Avenue",
      line1: "12 Roxas Avenue",
      landmark: "",
      point: { lat: 7.0712, lng: 125.6101 },
    },
  });
  jest.mocked(api.saveAddress).mockResolvedValue({
    id: "addr_new",
    label: "Office",
    addressLine: "12 Roxas Avenue, Davao City",
    point: { lat: 7.0712, lng: 125.6101 },
    isDefault: false,
  } as api.ClientAddress);
  useExpress.getState().reset();

  await renderInSafeArea(<SavedPlaceScreen />);
  await waitFor(() => expect(reverseNominatim).toHaveBeenCalledWith({ lat: 7.0712, lng: 125.6101 }, expect.any(String), undefined, expect.anything()));
  await waitFor(() => expect(screen.getByLabelText("Street and building").props.value).toBe("12 Roxas Avenue"));

  fireEvent.press(screen.getByText("Save this address"));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(useExpress.getState().place).toEqual({ lat: 7.0712, lng: 125.6101, label: "12 Roxas Avenue, Davao City", addressId: "addr_new" });
});
