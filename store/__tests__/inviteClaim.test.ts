import * as api from "@/lib/api";
import { resetInstallationIdCacheForTests } from "@/lib/installationId";
import { activateSignupClient, useInviteClaim } from "@/store/inviteClaim";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), activateClerkClient: jest.fn(), claimInviteFriend: jest.fn() }));

const claim = api.claimInviteFriend as jest.Mock;
const CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";
const LINK = `https://gridgo.talasora.com/invite?code=${CODE}`;
const friend = { id: "usr_friend" };

beforeEach(() => {
  claim.mockReset();
  (api.activateClerkClient as jest.Mock).mockReset().mockResolvedValue({ ...friend, role: "client" });
  resetInstallationIdCacheForTests();
  useInviteClaim.setState({ hydrated: true, code: "", source: null, handoverChecked: false, retry: null, notice: null });
});

describe("sign-up with a code", () => {
  it("sends the code once with the new account and the installation, then says it counted", async () => {
    claim.mockResolvedValue({ serverTime: "x", enabled: true });
    useInviteClaim.getState().setCode(` ${CODE.toLowerCase()} `);
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived(friend);

    expect(claim).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith(CODE, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(useInviteClaim.getState().code).toBe("");
    expect(useInviteClaim.getState().notice).toEqual({
      userId: friend.id,
      title: "You joined with a friend's link",
      body: "When you pay for your first order, you each get a voucher.",
    });

    // The same account arriving again (a relaunch) sends nothing more.
    await useInviteClaim.getState().accountArrived(friend);
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it("takes the code out of a pasted invite link", async () => {
    claim.mockResolvedValue({ serverTime: "x", enabled: true });
    useInviteClaim.getState().setCode(` ${LINK} `);
    expect(useInviteClaim.getState().code).toBe(CODE);
    await activateSignupClient();
    expect(api.activateClerkClient).toHaveBeenCalledWith({ inviteCode: CODE });
    await useInviteClaim.getState().accountArrived(friend);
    expect(claim).toHaveBeenCalledWith(CODE, expect.any(String));
  });

  it("keeps the field editable after failed activation without scheduling a claim", async () => {
    useInviteClaim.getState().setCode(CODE);
    (api.activateClerkClient as jest.Mock).mockRejectedValueOnce(new Error("offline"));
    await expect(activateSignupClient()).rejects.toThrow("offline");
    expect(useInviteClaim.getState()).toMatchObject({ code: CODE, retry: null });
    expect(claim).not.toHaveBeenCalled();
  });

  it("never claims an expired activation or one belonging to another account", async () => {
    useInviteClaim.getState().setCode(CODE);
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived({ id: "another" });
    expect(useInviteClaim.getState().retry).toBeNull();
    useInviteClaim.setState({ retry: { userId: friend.id, code: CODE, until: Date.now() - 1 } });
    await useInviteClaim.getState().accountArrived(friend);
    expect(claim).not.toHaveBeenCalled();
    expect(useInviteClaim.getState().retry).toBeNull();
  });

  it("sends nothing without a code", async () => {
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived(friend);
    expect(claim).not.toHaveBeenCalled();
    expect(useInviteClaim.getState().notice).toBeNull();
  });

  it("never sends a code for an account that already existed, and drops it", async () => {
    useInviteClaim.getState().setCode(CODE);
    await useInviteClaim.getState().accountArrived(friend);
    expect(claim).not.toHaveBeenCalled();
    expect(useInviteClaim.getState().code).toBe("");
  });

  it.each([
    ["invalid_invite_code", 400, "GRIDGO could not find that invite code, so it was not counted."],
    ["referral_own_code", 409, "That is your own invite code, so it was not counted."],
    ["referral_already_claimed", 409, "Your account already joined with an invite code, so this one was not counted."],
    ["referral_account_not_new", 409, "Invite codes count only for new accounts, so this one was not counted."],
    ["referral_same_phone", 409, "This phone already has a GRIDGO account, so the invite was not counted."],
  ])("says %s on Home and keeps the account", async (error, status, body) => {
    claim.mockRejectedValue(new api.ApiError(status, { error }));
    useInviteClaim.getState().setCode(CODE);
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived(friend);
    expect(useInviteClaim.getState().notice).toEqual({ userId: friend.id, title: "Invite code not counted", body });
    expect(useInviteClaim.getState().retry).toBeNull();
  });

  it.each([
    ["switch off", new api.ApiError(409, { error: "invite_friend_off" })],
    ["older GRIDGO", new api.ApiError(404, { error: "not_found" })],
  ])("says nothing when the %s", async (_label, error) => {
    claim.mockRejectedValue(error);
    useInviteClaim.getState().setCode(CODE);
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived(friend);
    expect(useInviteClaim.getState().notice).toBeNull();
    expect(useInviteClaim.getState().retry).toBeNull();
  });

  it("tries again for the same account after network trouble, and for nobody else", async () => {
    claim.mockRejectedValueOnce(new TypeError("Network request failed"));
    useInviteClaim.getState().setCode(CODE);
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived(friend);
    expect(useInviteClaim.getState().retry).toMatchObject({ userId: friend.id, code: CODE });

    await useInviteClaim.getState().accountArrived({ id: "usr_other" });
    expect(claim).toHaveBeenCalledTimes(1);

    useInviteClaim.setState({ retry: { userId: friend.id, code: CODE, until: Date.now() + 1000 } });
    claim.mockResolvedValueOnce({ serverTime: "x", enabled: true });
    await useInviteClaim.getState().accountArrived(friend);
    expect(claim).toHaveBeenCalledTimes(2);
    expect(useInviteClaim.getState().notice?.title).toBe("You joined with a friend's link");
  });
});

describe("the hand-over on first open", () => {
  const readers = (platform: string, referrer: string | null, clipboard: string | null) => ({
    platform,
    installReferrer: jest.fn(async () => referrer),
    clipboard: jest.fn(async () => clipboard),
  });

  it("reads nothing on an iPhone when the field only appears, and the clipboard on focus", async () => {
    const ios = readers("ios", null, CODE);
    await useInviteClaim.getState().checkHandover(ios, "open");
    expect(ios.clipboard).not.toHaveBeenCalled();
    expect(useInviteClaim.getState()).toMatchObject({ code: "", handoverChecked: false });
    await useInviteClaim.getState().checkHandover(ios);
    expect(ios.clipboard).toHaveBeenCalledTimes(1);
    expect(useInviteClaim.getState()).toMatchObject({ code: CODE, source: "link", handoverChecked: true });
  });

  it("reads the Android referrer as soon as the field appears", async () => {
    const android = readers("android", `code=${CODE}`, null);
    await useInviteClaim.getState().checkHandover(android, "open");
    expect(useInviteClaim.getState()).toMatchObject({ code: CODE, source: "link" });
  });

  it("fills the field from the Android install referrer", async () => {
    await useInviteClaim.getState().checkHandover(readers("android", CODE, null));
    expect(useInviteClaim.getState()).toMatchObject({ code: CODE, source: "link", handoverChecked: true });
  });

  it("leaves the field empty when Android has no referrer code", async () => {
    await useInviteClaim.getState().checkHandover(readers("android", "utm_source=google-play&utm_medium=organic", null));
    expect(useInviteClaim.getState()).toMatchObject({ code: "", source: null, handoverChecked: true });
  });

  it("fills the field from the code the iPhone invite page copied", async () => {
    await useInviteClaim.getState().checkHandover(readers("ios", null, CODE));
    expect(useInviteClaim.getState()).toMatchObject({ code: CODE, source: "link" });
  });

  it("leaves the field empty when the iPhone clipboard holds no invite link", async () => {
    await useInviteClaim.getState().checkHandover(readers("ios", null, "lunch at noon"));
    expect(useInviteClaim.getState().code).toBe("");
  });

  it("uses the typed fallback when iPhone paste is denied", async () => {
    const ios = readers("ios", null, null);
    ios.clipboard.mockRejectedValueOnce(new Error("Paste denied"));
    await useInviteClaim.getState().checkHandover(ios);
    useInviteClaim.getState().setCode(" typed123 ");
    await activateSignupClient();
    await useInviteClaim.getState().accountArrived(friend);
    expect(api.activateClerkClient).toHaveBeenCalledWith({ inviteCode: "TYPED123" });
    expect(claim).toHaveBeenCalledWith("TYPED123", expect.any(String));
  });

  it("does not refill a cleared field when a late Play referrer arrives", async () => {
    const android = readers("android", CODE, null);
    android.installReferrer.mockImplementationOnce(async () => {
      useInviteClaim.getState().setCode("");
      return CODE;
    });
    await useInviteClaim.getState().checkHandover(android, "open");
    expect(useInviteClaim.getState().code).toBe("");
  });

  it("reads once per installation, and never over a typed code", async () => {
    useInviteClaim.getState().setCode("TYPED1234");
    const first = readers("ios", null, LINK);
    await useInviteClaim.getState().checkHandover(first);
    expect(useInviteClaim.getState().code).toBe("TYPED1234");
    const second = readers("ios", null, LINK);
    await useInviteClaim.getState().checkHandover(second);
    expect(second.clipboard).not.toHaveBeenCalled();
  });
});
