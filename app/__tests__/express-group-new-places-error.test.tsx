import { fireEvent, screen } from "@testing-library/react-native";

import NewGroupScreen from "@/app/express/group/new";
import * as api from "@/lib/api";
import { CONNECTION_ERROR_MESSAGE, ConnectionError } from "@/lib/connectionError";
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

// A saved places read that failed says so with Try again, instead of an empty
// list that reads as "no saved places" (stuck "Cannot reach GRIDGO", 12 Dec).
// Two presses: the only test in this file.
it("says a failed saved places read and reads again on Try again", async () => {
  useExpressGroup.getState().reset();
  jest.mocked(api.listAddresses).mockRejectedValueOnce(new ConnectionError()).mockResolvedValue([HOME] as never);
  await renderScreen(<NewGroupScreen />);
  fireEvent.press(await screen.findByText("Deliver"));
  expect(await screen.findByText(CONNECTION_ERROR_MESSAGE)).toBeTruthy();
  expect(screen.queryByText("Home")).toBeNull();

  fireEvent.press(screen.getByText("Try again"));
  expect(await screen.findByText("Home")).toBeTruthy();
  expect(screen.queryByText(CONNECTION_ERROR_MESSAGE)).toBeNull();
});
