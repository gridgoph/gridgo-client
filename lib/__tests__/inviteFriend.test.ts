import { ApiError, type InviteFriendRead } from "@/lib/api";
import {
  claimOutcome,
  inviteCodeFromClipboard,
  inviteCodeFromInput,
  inviteCodeFromReferrer,
  inviteFriendCounts,
  inviteFriendExplainer,
  inviteFriendOn,
  inviteFriendShareMessage,
  inviteFriendView,
  normalizeInviteCode,
} from "@/lib/inviteFriend";
import { readHandoverCode } from "@/lib/inviteHandover";

const CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";
const LINK = `https://gridgo.talasora.com/invite?code=${CODE}`;

function read(over: Partial<InviteFriendRead> = {}): InviteFriendRead {
  return {
    serverTime: "2026-12-12T00:00:00.000Z",
    enabled: true,
    code: CODE,
    link: LINK,
    voucherValidityDays: 30,
    counts: { downloaded: 2, firstOrder: 1, vouchersEarned: 1 },
    invitedBy: null,
    ...over,
  };
}

describe("the share link", () => {
  it("is GRIDGO's invite page carrying the client's code, unchanged", () => {
    expect(inviteFriendView(read())?.link).toBe(LINK);
    expect(inviteFriendShareMessage(LINK)).toBe(`Get GRIDGO, the print shop app for Davao, with my link: ${LINK}`);
    expect(inviteFriendShareMessage(LINK)).not.toMatch(/₱|\d+\s*(peso|PHP)/i);
  });

  it("is withheld while GRIDGO has no link, or one that does not carry this code over https", () => {
    expect(inviteFriendView(read({ link: null }))?.link).toBeNull();
    expect(inviteFriendView(read({ link: `http://gridgo.talasora.com/invite?code=${CODE}` }))?.link).toBeNull();
    expect(inviteFriendView(read({ link: "https://gridgo.talasora.com/invite?code=OTHERCODE1" }))?.link).toBeNull();
  });

  it("reads off when the switch is off or the field is absent", () => {
    expect(inviteFriendView({ serverTime: "x", enabled: false })).toBeNull();
    expect(inviteFriendOn({ inviteFriend: { enabled: true } })).toBe(true);
    expect(inviteFriendOn({ inviteFriend: { enabled: false } })).toBe(false);
    expect(inviteFriendOn({})).toBe(false);
    expect(inviteFriendOn(null)).toBe(false);
  });
});

it("says the report's words and GRIDGO's counts", () => {
  const view = inviteFriendView(read())!;
  expect(inviteFriendExplainer(view)).toBe(
    "When a friend downloads GRIDGO with your link and pays for their first order, you each get a voucher, valid 30 days. Downloading alone does not earn one.",
  );
  expect(inviteFriendCounts(view)).toEqual([
    { key: "downloaded", label: "Downloaded", detail: "Signed up with your link.", value: 2 },
    { key: "firstOrder", label: "First order", detail: "Paid for their first order.", value: 1 },
    { key: "vouchersEarned", label: "Vouchers earned", detail: "Valid 30 days.", value: 1 },
  ]);
});

describe("the hand-over", () => {
  it("reads the Play install referrer's code", () => {
    // What the invite page sends (gridgo-landing#70): `&referrer=<code>`.
    expect(inviteCodeFromReferrer(CODE)).toBe(CODE);
    // What the invite page sends (gridgo-landing#70): `referrer=code%3D<code>`, with Google's utm_* beside it.
    expect(inviteCodeFromReferrer(`code=${CODE}`)).toBe(CODE);
    expect(inviteCodeFromReferrer(`utm_source=google-play&utm_medium=organic&code=${CODE}&utm_campaign=x`)).toBe(CODE);
    expect(inviteCodeFromReferrer(`code%3D${CODE}%26utm_source%3Dgoogle-play`)).toBe(CODE);
    expect(inviteCodeFromReferrer(`code=${CODE.toLowerCase()}&utm_source=gridgo`)).toBe(CODE);
    expect(inviteCodeFromReferrer(`utm_source=x&code%3D=1&code=${CODE}`)).toBe(CODE);
    expect(inviteCodeFromReferrer("utm_source=google-play&utm_medium=organic")).toBeNull();
    expect(inviteCodeFromReferrer("")).toBeNull();
  });

  it("reads only an invite link off the iPhone clipboard", () => {
    expect(inviteCodeFromClipboard(` ${LINK} `)).toBe(CODE);
    expect(inviteCodeFromClipboard(`https://gridgo.example/invite/?code=${CODE}`)).toBe(CODE);
    // What the invite page copies (gridgo-landing#70): the plain code.
    expect(inviteCodeFromClipboard(` ${CODE.toLowerCase()}\n`)).toBe(CODE);
    expect(inviteCodeFromClipboard("ABC123")).toBeNull();
    expect(inviteCodeFromClipboard(`https://elsewhere.test/page?code=${CODE}`)).toBeNull();
    expect(inviteCodeFromClipboard("my shopping list")).toBeNull();
  });

  it("uses the referrer on Android and the clipboard on iPhone, and nothing else", async () => {
    const installReferrer = jest.fn(async () => `code=${CODE}`);
    const clipboard = jest.fn(async () => LINK);
    expect(await readHandoverCode({ platform: "android", installReferrer, clipboard })).toBe(CODE);
    expect(clipboard).not.toHaveBeenCalled();
    expect(await readHandoverCode({ platform: "ios", installReferrer, clipboard })).toBe(CODE);
    expect(await readHandoverCode({ platform: "web", installReferrer, clipboard })).toBeNull();
    expect(
      await readHandoverCode({ platform: "android", installReferrer: () => Promise.reject(new Error("service")), clipboard }),
    ).toBeNull();
  });
});

it("takes a typed code or a pasted invite link in the field", () => {
  expect(inviteCodeFromInput(` ${CODE.toLowerCase()} `)).toBe(CODE);
  expect(inviteCodeFromInput(LINK)).toBe(CODE);
  expect(inviteCodeFromInput("")).toBeNull();
});

it("normalizes codes as GRIDGO compares them", () => {
  expect(normalizeInviteCode(`  ${CODE.toLowerCase()} `)).toBe(CODE);
  expect(normalizeInviteCode("ab")).toBeNull();
  expect(normalizeInviteCode("has space")).toBeNull();
});

describe("a claim's answer", () => {
  const refused = (status: number, error: string) => claimOutcome({ ok: false, error: new ApiError(status, { error }) });

  it.each([
    ["invalid_invite_code", 400, "GRIDGO could not find that invite code, so it was not counted."],
    ["referral_own_code", 409, "That is your own invite code, so it was not counted."],
    ["referral_already_claimed", 409, "Your account already joined with an invite code, so this one was not counted."],
    ["referral_account_not_new", 409, "Invite codes count only for new accounts, so this one was not counted."],
    ["referral_same_phone", 409, "This phone already has a GRIDGO account, so the invite was not counted."],
    ["invalid_tester_installation_id", 400, "GRIDGO could not count the invite on this phone."],
  ])("%s is said plainly", (code, status, message) => {
    expect(refused(status, code)).toEqual({ kind: "refused", message });
  });

  it("says nothing when the switch is off or GRIDGO has no such route", () => {
    expect(refused(409, "invite_friend_off")).toEqual({ kind: "silent" });
    expect(refused(404, "not_found")).toEqual({ kind: "silent" });
  });

  it("keeps the code for later on network or server trouble", () => {
    expect(claimOutcome({ ok: false, error: new TypeError("Network request failed") })).toEqual({ kind: "retry" });
    expect(refused(503, "unavailable")).toEqual({ kind: "retry" });
  });
});
