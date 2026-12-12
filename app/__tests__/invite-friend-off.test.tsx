import { screen } from "@testing-library/react-native";

import InviteScreen from "@/app/invite";
import { inviteRead, LINK, setUpInvite } from "@/test/inviteHarness";
import { renderScreen } from "@/test/renderScreen";

/* Switch off, or a GRIDGO without the routes: the Founding User invite, exactly as before. No presses. */

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), createTesterInvite: jest.fn(), getInviteFriend: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  setUpInvite();
  api.getInviteFriend.mockReset();
  api.createTesterInvite.mockReset();
  api.createTesterInvite.mockResolvedValue(inviteRead());
});

it.each([
  ["the switch is off", () => api.getInviteFriend.mockResolvedValue({ serverTime: "x", enabled: false })],
  ["GRIDGO is older", () => api.getInviteFriend.mockRejectedValue(new api.ApiError(404, { error: "not_found" }))],
])("shows today's invite when %s", async (_label, arrange) => {
  arrange();
  await renderScreen(<InviteScreen />);

  expect(await screen.findByText(LINK)).toBeTruthy();
  expect(screen.getByLabelText("Invited: 3. Sent the sign-up form with your code")).toBeTruthy();
  expect(screen.getByText(/same email on the sign-up form/)).toBeTruthy();
  expect(screen.queryByText(/Downloaded/)).toBeNull();
});
