import { screen } from "@testing-library/react-native";

import InviteScreen from "@/app/invite";
import { FRIEND_LINK, friendRead, setUpInvite } from "@/test/inviteHarness";
import { renderScreen } from "@/test/renderScreen";

/* Invite a friend switched on (gridgo-api#596): the report's words, GRIDGO's link and counts. No presses. */

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  createTesterInvite: jest.fn(),
  getInviteFriend: jest.fn(),
  createInviteFriendCode: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  setUpInvite();
  api.getInviteFriend.mockReset();
  api.createInviteFriendCode.mockReset();
  api.createTesterInvite.mockReset();
});

it("shares GRIDGO's invite link and shows the report's words and counts", async () => {
  api.getInviteFriend.mockResolvedValue(friendRead());
  await renderScreen(<InviteScreen />);

  expect(await screen.findByText(FRIEND_LINK)).toBeTruthy();
  expect(FRIEND_LINK).toMatch(/^https:\/\/gridgo\.talasora\.com\/invite\?code=[0-9A-F]{24}$/);
  expect(
    screen.getByText(
      "When a friend downloads GRIDGO with your link and pays for their first order, you each get a voucher, valid 30 days. Downloading alone does not earn one.",
    ),
  ).toBeTruthy();
  expect(screen.getByLabelText("Downloaded: 2. Signed up with your link.")).toBeTruthy();
  expect(screen.getByLabelText("First order: 1. Paid for their first order.")).toBeTruthy();
  expect(screen.getByLabelText("Vouchers earned: 1. Valid 30 days.")).toBeTruthy();
  // The note about using the same email on the sign-up form is gone, and no amount is named.
  expect(screen.queryByText(/same email/)).toBeNull();
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.getByRole("button", { name: "Share" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Copy link" })).toBeEnabled();
  // The old programme is not asked.
  expect(api.createTesterInvite).not.toHaveBeenCalled();
  expect(api.createInviteFriendCode).not.toHaveBeenCalled();
});

it("makes the code the first time, and holds Share until GRIDGO has a link address", async () => {
  api.getInviteFriend.mockResolvedValue(friendRead({ code: null, link: null }));
  api.createInviteFriendCode.mockResolvedValue(friendRead({ link: null }));
  await renderScreen(<InviteScreen />);

  expect(await screen.findByText("Your link is not ready yet. Check back soon.")).toBeTruthy();
  expect(api.createInviteFriendCode).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f-]{36}$/));
  expect(screen.getByRole("button", { name: "Share" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Copy link" })).toBeDisabled();
});
