import type { ReactElement } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import WhereScreen from "@/app/request/where";
import { listAddresses, saveAddress } from "@/lib/api";

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ next: "checkout" }),
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listAddresses: jest.fn(async () => []),
    saveAddress: jest.fn(),
    setCartDropoffs: jest.fn(),
  };
});

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

describe("Where is it going?", () => {
  it("asks for search, current location, street and a pin — not a barangay", async () => {
    await renderInSafeArea(<WhereScreen />);

    expect(await screen.findByText("Pin your drop-off")).toBeTruthy();
    expect(screen.getByLabelText("Search location")).toBeTruthy();
    expect(screen.getByLabelText("Use my location")).toBeTruthy();
    expect(screen.getByLabelText("Street and building")).toBeTruthy();
    expect(screen.getByLabelText("Street and building").props.returnKeyType).toBe("next");
    expect(screen.getByLabelText("Landmark").props.returnKeyType).toBe("next");
    expect(screen.getByLabelText("Name this place").props.returnKeyType).toBe("done");
    expect(screen.getByText("Save this address")).toBeTruthy();
    expect(screen.queryByLabelText("Barangay")).toBeNull();
    expect(screen.queryByText(/barangay/i)).toBeNull();

    await waitFor(() => {
      expect(listAddresses).toHaveBeenCalled();
    });
  });

  it("points back to the map when the form is submitted without a pin", async () => {
    await renderInSafeArea(<WhereScreen />);
    await fireEvent.press(screen.getByText("Save this address"));
    expect(await screen.findByText("Search or tap the map to set a pin.")).toBeTruthy();
    expect(saveAddress).not.toHaveBeenCalled();
  });
});
