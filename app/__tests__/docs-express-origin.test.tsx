import { screen, waitFor } from "@testing-library/react-native";

import DocsScreen from "@/app/(tabs)/docs";
import * as api from "@/lib/api";
import * as nativeModules from "@/lib/nativeModules";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => jest.requireActual("@/test/docsScreenHarness").docsRouter(() => undefined));
jest.mock("@/lib/api", () => jest.requireActual("@/test/docsScreenHarness").docsApiMock());
jest.mock("@/lib/shopBoards", () => jest.requireActual("@/test/docsScreenHarness").docsBoardsMock());

const Location = {
  Accuracy: { Balanced: 3, Low: 1, High: 4, Highest: 5 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
};
jest.spyOn(nativeModules, "getLocationNative").mockReturnValue(Location as never);

beforeEach(() => {
  jest.mocked(api.listExpressShops).mockClear();
  Location.getForegroundPermissionsAsync.mockReset();
  Location.requestForegroundPermissionsAsync.mockReset();
  Location.getCurrentPositionAsync.mockReset();
});

// The Express count is read from the same place Express defaults to.
it("counts Express shops near the phone when location is allowed, without any dialog", async () => {
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
  Location.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 7.1, longitude: 125.62 } });
  await renderScreen(<DocsScreen />);
  await waitFor(() =>
    expect(api.listExpressShops).toHaveBeenCalledWith({ lat: 7.1, lng: 125.62 }, "nearest", "pickup", { acceptFirst: true }),
  );
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 5, mayShowUserSettingsDialog: false });
});

it("counts from the saved place, and asks nothing, while the phone has not decided", async () => {
  Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "undetermined", canAskAgain: true });
  await renderScreen(<DocsScreen />);
  expect(await screen.findByText("Ready in ~10 min · 2 shops near you")).toBeTruthy();
  expect(api.listExpressShops).toHaveBeenCalledWith({ lat: 7.06, lng: 125.6 }, "nearest", "pickup", { acceptFirst: true });
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
});
