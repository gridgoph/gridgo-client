import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import NewGroupScreen from "@/app/express/group/new";
import * as api from "@/lib/api";
import * as deviceLocation from "@/lib/deviceLocation";
import { useExpressGroup } from "@/store/expressGroup";
import { groupFixture } from "@/test/expressGroup";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return { useRouter: () => router, useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(),
  createExpressGroup: jest.fn(),
}));

const HOME = { id: "addr_1", label: "Home", addressLine: "City Hall, San Pedro St", isDefault: true, point: { lat: 7.06, lng: 125.6 } };
const WORK = { id: "addr_2", label: "Work", addressLine: "Ateneo, Roxas Ave", isDefault: false, point: { lat: 7.07, lng: 125.61 } };
const HERE: deviceLocation.DeviceLocationResult = { status: "ok", point: { lat: 7.1, lng: 125.62 } };

function setUp() {
  useExpressGroup.getState().reset();
  jest.mocked(api.listAddresses).mockResolvedValue([HOME, WORK] as never);
  jest.mocked(api.createExpressGroup).mockResolvedValue({ group: groupFixture({ id: "grp_new" }), inviteToken: "tok" });
}

/** The pick-up default's location read, answered when the test says. */
function heldDefault() {
  let answer: (value: deviceLocation.DeviceLocationResult) => void = () => undefined;
  const locate = jest.spyOn(deviceLocation, "locateForDefault").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  return { locate, answer: (value: deviceLocation.DeviceLocationResult) => act(async () => answer(value)) };
}

// Review of #543: "Use my location" tapped, then a saved place picked before
// the phone answered. The late answer must not replace the saved place.
it("keeps the saved place picked while Use my location was still finding the phone", async () => {
  setUp();
  jest.spyOn(deviceLocation, "locateForDefault").mockResolvedValue({ status: "denied", message: deviceLocation.LOCATION_DENIED });
  let answer: (value: deviceLocation.DeviceLocationResult) => void = () => undefined;
  jest.spyOn(deviceLocation, "requestCurrentLocation").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await renderScreen(<NewGroupScreen />);
  await fireEvent.press(await screen.findByText("Pick up"));
  await fireEvent.press(await screen.findByText("Use my location"));
  await fireEvent.press(screen.getByText("Work"));
  await act(async () => answer(HERE));
  await fireEvent.press(screen.getByText("Start group"));
  await waitFor(() =>
    expect(api.createExpressGroup).toHaveBeenCalledWith({ fulfillmentMode: "pickup", location: { lat: 7.07, lng: 125.61 }, timeLimitMinutes: 30 }),
  );
});
