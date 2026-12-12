import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";

import InviteScreen from "@/app/invite";
import { FRIEND_LINK, friendRead, setUpInvite } from "@/test/inviteHarness";
import { renderScreen } from "@/test/renderScreen";

/* Invite a friend switched on: Share sends GRIDGO's link unchanged. One press. */

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getInviteFriend: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

it("opens the share sheet with the GRIDGO invite link", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
  setUpInvite();
  api.getInviteFriend.mockResolvedValue(friendRead());
  await renderScreen(<InviteScreen />);
  expect(await screen.findByText(FRIEND_LINK)).toBeTruthy();

  fireEvent.press(screen.getByRole("button", { name: "Share" }));

  await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
  expect(share.mock.calls[0][0]).toEqual({
    url: FRIEND_LINK,
    title: "Invite a friend",
    message: `Get GRIDGO, the print shop app for Davao, with my link: ${FRIEND_LINK}`,
  });
});
