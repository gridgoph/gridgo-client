import { waitFor } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { resetInstallationIdCacheForTests } from "@/lib/installationId";
import { activateSignupClient, useInviteClaim } from "@/store/inviteClaim";
import { useSession } from "@/store/session";

/*
 * The claim rides on the account arriving in the session (store/session.ts),
 * not on the sign-up screen: a code typed or handed over before the account
 * existed goes out once, with the new account (QA 12 Dec 2026, B1).
 */

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), activateClerkClient: jest.fn(), claimInviteFriend: jest.fn() }));

const claim = api.claimInviteFriend as jest.Mock;
const CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";
const friend: api.User = { id: "usr_friend", email: "friend@example.test", name: "Friend", role: "client", accountType: "individual" };

beforeEach(() => {
  claim.mockReset();
  (api.activateClerkClient as jest.Mock).mockReset().mockResolvedValue({ ...friend, role: "client" });
  resetInstallationIdCacheForTests();
  useSession.setState({ user: null, loading: false, error: null, source: null, signingOut: false, justProvisioned: false });
  useInviteClaim.setState({ hydrated: true, code: CODE, source: "link", handoverChecked: true, retry: null, notice: null });
});

it("sends the code exactly once when the new account arrives", async () => {
  claim.mockResolvedValue({ serverTime: "x", enabled: true });
  const activated = await activateSignupClient();
  useSession.getState().adoptClerkUser(activated, { provisioned: true });
  await waitFor(() => expect(claim).toHaveBeenCalledTimes(1));
  expect(claim).toHaveBeenCalledWith(CODE, expect.any(String));

  // The same account read again (a refresh, a relaunch) sends nothing more.
  useSession.getState().setUser({ ...friend, name: "Friend again" });
  useSession.getState().adoptClerkUser(friend, { provisioned: false });
  await Promise.resolve();
  expect(claim).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(useInviteClaim.getState().notice?.title).toBe("You joined with a friend's link"));
});

it.each([
  ["the programme is off", new api.ApiError(409, { error: "invite_friend_off" })],
  ["GRIDGO is older", new api.ApiError(404, { error: "not_found" })],
])("says nothing and tries nothing again when %s", async (_label, error) => {
  claim.mockRejectedValue(error);
  const activated = await activateSignupClient();
  useSession.getState().adoptClerkUser(activated, { provisioned: true });
  await waitFor(() => expect(claim).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(useInviteClaim.getState().code).toBe(""));
  await Promise.resolve();
  expect(useInviteClaim.getState()).toMatchObject({ notice: null, retry: null });
});

it("leaves an account that already existed alone, and drops the code", async () => {
  useSession.getState().adoptClerkUser(friend, { provisioned: false });
  await waitFor(() => expect(useInviteClaim.getState().code).toBe(""));
  expect(claim).not.toHaveBeenCalled();
  expect(useInviteClaim.getState().notice).toBeNull();
});
