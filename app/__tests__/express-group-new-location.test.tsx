import { fireEvent, screen } from "@testing-library/react-native";

import NewGroupScreen from "@/app/express/group/new";
import * as api from "@/lib/api";
import * as deviceLocation from "@/lib/deviceLocation";
import { useExpressGroup } from "@/store/expressGroup";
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

// A group pick-up starts from where the phone is, asked for when Pick up is chosen.
it("starts a pick-up from the phone's position, asking once", async () => {
  useExpressGroup.getState().reset();
  jest.mocked(api.listAddresses).mockResolvedValue([HOME] as never);
  const locate = jest
    .spyOn(deviceLocation, "locateForDefault")
    .mockResolvedValue({ status: "ok", point: { lat: 7.07, lng: 125.61 } });
  await renderScreen(<NewGroupScreen />);
  fireEvent.press(await screen.findByText("Pick up"));
  expect(await screen.findByRole("radio", { name: "Use my location", selected: true })).toBeTruthy();
  expect(locate).toHaveBeenCalledTimes(1);
  expect(locate).toHaveBeenCalledWith(true);
  expect(screen.getByRole("radio", { name: /Home/, selected: false })).toBeTruthy();
});
