import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import NewGroupScreen from "@/app/express/group/new";
import * as api from "@/lib/api";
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

it("reveals an incomplete receiver and sends only the corrected fields to GRIDGO", async () => {
  useExpressGroup.getState().reset();
  jest.mocked(api.listAddresses).mockResolvedValue([HOME] as never);
  jest.mocked(api.createExpressGroup).mockResolvedValue({ group: groupFixture({ id: "grp_new" }), inviteToken: "tok" });
  await renderScreen(<NewGroupScreen />);
  await fireEvent.press(await screen.findByText("Deliver"));
  await screen.findByText(HOME.addressLine);
  const toggle = () => screen.getByRole("button", { name: "Backup receiver" });
  expect(toggle().props.accessibilityState.expanded).toBe(false);
  await fireEvent.press(toggle());
  await fireEvent.changeText(screen.getByLabelText("Backup name"), " Alex ");
  await fireEvent.press(toggle());
  await fireEvent.press(screen.getByText("Start group"));
  expect(api.createExpressGroup).not.toHaveBeenCalled();
  expect(await screen.findByText("Enter their phone number.")).toBeTruthy();
  expect(toggle().props.accessibilityState.expanded).toBe(true);
  await fireEvent.changeText(screen.getByLabelText("Backup phone"), " 09000000000 ");
  await fireEvent.press(screen.getByText("Start group"));
  await waitFor(() => expect(api.createExpressGroup).toHaveBeenCalledWith(expect.objectContaining({
    fulfillmentMode: "delivery",
    backupReceiver: { name: "Alex", phone: "09000000000" },
  })));
});
