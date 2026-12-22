import { fireEvent, screen, waitFor } from "@testing-library/react-native";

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

it("restores the saved delivery address after explicitly choosing the phone for pickup", async () => {
  setUp();
  jest.spyOn(deviceLocation, "locateForDefault").mockResolvedValue({ status: "denied", message: deviceLocation.LOCATION_DENIED });
  jest.spyOn(deviceLocation, "requestCurrentLocation").mockResolvedValue(HERE);
  await renderScreen(<NewGroupScreen />);
  await fireEvent.press(await screen.findByText("Pick up"));
  await fireEvent.press(await screen.findByText("Use my location"));
  expect(await screen.findByRole("radio", { name: "Use my location", selected: true })).toBeTruthy();
  await fireEvent.press(screen.getByText("Deliver"));
  expect(await screen.findByRole("radio", { name: /Home/, selected: true })).toBeTruthy();
  expect(screen.getByText("City Hall, San Pedro St").props.numberOfLines).toBeUndefined();
  expect(screen.getByText("60 min").props.numberOfLines).toBeUndefined();
  expect(screen.queryByLabelText("Backup phone")).toBeNull();
  await fireEvent.press(screen.getByText("60 min"));
  await fireEvent.press(screen.getByText("Start group"));
  await waitFor(() =>
    expect(api.createExpressGroup).toHaveBeenCalledWith({
      fulfillmentMode: "delivery",
      location: { lat: 7.06, lng: 125.6 },
      dropoff: { lat: 7.06, lng: 125.6, label: HOME.addressLine },
      timeLimitMinutes: 60,
    }),
  );
});
