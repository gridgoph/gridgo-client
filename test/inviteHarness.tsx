import type { FoundingTesterRead, InviteFriendRead, TesterInvites } from "@/lib/api";
import { useFoundingTester } from "@/store/foundingTester";
import { useInviteFriend } from "@/store/inviteFriend";
import { useSession } from "@/store/session";

/** Shared set-up for the invite screen's tests, which are split one press per file. */

export const LINK = "https://forms.example.test/signup?entry.123=490AACF00590880CC0461E17";

export function inviteRead(invites: Partial<TesterInvites> = {}): FoundingTesterRead {
  return {
    serverTime: new Date().toISOString(),
    foundingTester: {
      eligible: true,
      label: null,
      awardedAt: null,
      missions: { added: true, placed: false, tracked: false, received: false, rated: false },
      completedCount: 1,
      rewardStatus: "pending",
      reward: null,
    },
    invites: { code: "490AACF00590880CC0461E17", link: LINK, invited: 3, joined: 2, completed: 1, ...invites },
  };
}

export function setUpInvite() {
  useFoundingTester.getState().resetAccount();
  useInviteFriend.getState().reset();
  useSession.setState({ user: { id: "u1", email: "c@example.test", name: "Client", role: "client" } } as never);
}

export const FRIEND_CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";
export const FRIEND_LINK = `https://gridgo.talasora.com/invite?code=${FRIEND_CODE}`;

/** `GET /me/invite-friend` with the switch on (gridgo-api `docs/INVITE_FRIEND_API.md`). */
export function friendRead(over: Partial<InviteFriendRead> = {}): InviteFriendRead {
  return {
    serverTime: new Date().toISOString(),
    enabled: true,
    code: FRIEND_CODE,
    link: FRIEND_LINK,
    voucherValidityDays: 30,
    counts: { downloaded: 2, firstOrder: 1, vouchersEarned: 1 },
    invitedBy: null,
    ...over,
  };
}
