import { act, fireEvent, screen } from "@testing-library/react-native";

import NewGroupScreen from "@/app/express/group/new";
import * as api from "@/lib/api";
import * as nativeModules from "@/lib/nativeModules";
import { useExpressGroup } from "@/store/expressGroup";
import { renderScreen } from "@/test/renderScreen";

// Focus as the router gives it: "Add a place" pushes the saved-place screen
// over this one (blur); going back focuses it again.
const mockFocus: { blur: (() => void) | null; refocus: (() => void) | null } = { blur: null, refocus: null };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = {
    push: jest.fn((href: string) => href === "/saved-place" && mockFocus.blur?.()),
    replace: jest.fn(),
    canGoBack: () => true,
  };
  return {
    useRouter: () => router,
    useFocusEffect: (effect: () => (() => void) | void) =>
      useEffect(() => {
        let cleanup = effect();
        mockFocus.blur = () => {
          cleanup?.();
          cleanup = undefined;
        };
        mockFocus.refocus = () => {
          cleanup = effect();
        };
        return () => cleanup?.();
      }, [effect]),
  };
});
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(), createExpressGroup: jest.fn() }));

const Location = {
  Accuracy: { Balanced: 3, Low: 1, High: 4, Highest: 5 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 7.1, longitude: 125.62 } })),
};
jest.spyOn(nativeModules, "getLocationNative").mockReturnValue(Location as never);
const UNDECIDED = { granted: false, status: "undetermined", canAskAgain: true };

// Re-review of #543: the pick-up permission dialog appeared over the
// saved-place screen. It waits until the group screen is back in front.
it("asks for location only once the group screen is in front again", async () => {
  useExpressGroup.getState().reset();
  jest.mocked(api.listAddresses).mockResolvedValue([]);
  let probe: (value: typeof UNDECIDED) => void = () => undefined;
  Location.getForegroundPermissionsAsync.mockImplementationOnce(() => new Promise((resolve) => (probe = resolve)));
  Location.getForegroundPermissionsAsync.mockResolvedValue(UNDECIDED);
  await renderScreen(<NewGroupScreen />);
  await fireEvent.press(await screen.findByText("Pick up"));
  await fireEvent.press(screen.getByText("Add a place"));
  await act(async () => probe(UNDECIDED));
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();

  await act(async () => mockFocus.refocus?.());
  expect(await screen.findByRole("radio", { name: "Use my location", selected: true })).toBeTruthy();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
});
