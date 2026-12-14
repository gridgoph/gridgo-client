/**
 * Invite a friend (gridgo-api#596; contract: gridgo-api
 * `docs/INVITE_FRIEND_API.md`).
 *
 * Pure. GRIDGO decides everything that counts — whether a code is real,
 * whether the account is new, whether the phone already has an account, when
 * a voucher is earned. This module reads its answers into what the invite
 * screen, the sign-up field and the Home notice say, and reads a code out of
 * the two hand-overs the link page makes:
 *
 * - Android: the Play Store link carries `referrer=code%3D<code>`, so the
 *   install referrer is `code=<code>`, perhaps beside Google's `utm_*`
 *   parameters (a bare code is read too).
 * - iPhone: the invite page copies the plain code when the App Store button
 *   is tapped (an invite link is read too), and the app reads it once when
 *   the person focuses the Invite code field.
 *
 * Agreed with the invite page in gridgoph/gridgo-landing#70.
 *
 * With the release switch off, or on a GRIDGO without the routes, the invite
 * screen is the Founding User one. Sign-up still offers the optional field,
 * because a person without an account cannot read the switch (`GET /settings`
 * answers 401); the claim it sends is then refused silently (`claimOutcome`).
 */

import { ApiError, type InviteFriendRead, type PlatformSettings } from "@/lib/api";

/** The invite page the link opens (decided 11 December 2026). The link itself is GRIDGO's, from `link`. */
export const INVITE_PAGE_URL = "https://gridgo.talasora.com/invite";

const VOUCHER_DAYS = 30;

/** Codes are 24 hex characters today; anything plainly code-shaped is kept and GRIDGO decides. */
const CODE_SHAPE = /^[A-Z0-9]{6,64}$/;
/** A bare personal code, exactly as GRIDGO makes them: what the invite page hands over. */
const BARE_CODE = /^[0-9A-F]{24}$/i;

/** Trimmed and upper-cased, as GRIDGO compares it; null when it is not code-shaped. */
export function normalizeInviteCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return CODE_SHAPE.test(code) ? code : null;
}

/** Whether GRIDGO runs Invite a friend. Absent (older GRIDGO) is off. */
export function inviteFriendOn(settings: Pick<PlatformSettings, "inviteFriend"> | null | undefined): boolean {
  return settings?.inviteFriend?.enabled === true;
}

/** The code in an install referrer: the bare code, or a query string such as `code=3F2A…&utm_source=…`. */
export function inviteCodeFromReferrer(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  let raw = referrer.trim();
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // Keep it as it came.
  }
  if (BARE_CODE.test(raw)) return normalizeInviteCode(raw);
  // As Play passes it, then once more decoded in case the whole value arrived encoded.
  for (const query of [referrer, raw]) {
    for (const part of query.split("&")) {
      const [key, ...rest] = part.split("=");
      if (key?.trim() !== "code") continue;
      let value = rest.join("=");
      try {
        value = decodeURIComponent(value);
      } catch {
        // Keep it as it came.
      }
      const code = normalizeInviteCode(value);
      if (code) return code;
    }
  }
  return null;
}

/**
 * The code in what the invite page put on the clipboard: a bare code exactly
 * as GRIDGO makes them, or an invite link — nothing else. Anything a person
 * copied for themselves is left alone.
 */
export function inviteCodeFromClipboard(text: string | null | undefined): string | null {
  const trimmed = text?.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return null;
  if (BARE_CODE.test(trimmed)) return normalizeInviteCode(trimmed);
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !/^\/invite\/?$/.test(url.pathname)) return null;
  return normalizeInviteCode(url.searchParams.get("code"));
}

/**
 * The code in what someone typed or pasted into the Invite code field: an
 * invite link gives up its code; anything else is trimmed and upper-cased.
 */
export function inviteCodeFromInput(text: string | null | undefined): string | null {
  return inviteCodeFromClipboard(text) ?? normalizeInviteCode(text);
}

export type InviteFriendView = {
  code: string | null;
  /** Offered to share only when it is GRIDGO's https link carrying this code. */
  link: string | null;
  voucherDays: number;
  counts: { downloaded: number; firstOrder: number; vouchersEarned: number };
};

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** The link, only when it is an https address carrying this code: anything else leads nowhere. */
function shareableLink(link: unknown, code: string | null): string | null {
  if (typeof link !== "string" || !code) return null;
  try {
    const url = new URL(link);
    if (url.protocol !== "https:") return null;
    return normalizeInviteCode(url.searchParams.get("code")) === code ? link : null;
  } catch {
    return null;
  }
}

/** GRIDGO's answer, or null when the programme is off. */
export function inviteFriendView(read: InviteFriendRead | null | undefined): InviteFriendView | null {
  if (!read || read.enabled !== true) return null;
  const code = normalizeInviteCode(read.code ?? null);
  return {
    code,
    link: shareableLink(read.link, code),
    voucherDays: count(read.voucherValidityDays) || VOUCHER_DAYS,
    counts: {
      downloaded: count(read.counts?.downloaded),
      firstOrder: count(read.counts?.firstOrder),
      vouchersEarned: count(read.counts?.vouchersEarned),
    },
  };
}

/** The screen's body, in the report's words. No amount. */
export function inviteFriendExplainer(view: Pick<InviteFriendView, "voucherDays">): string {
  return `When a friend downloads GRIDGO with your link and pays for their first order, you each get a voucher, valid ${view.voucherDays} days. Downloading alone does not earn one.`;
}

export type InviteFriendCount = { key: "downloaded" | "firstOrder" | "vouchersEarned"; label: string; detail: string; value: number };

/** YOUR INVITES, in the report's words and order. */
export function inviteFriendCounts(view: InviteFriendView): InviteFriendCount[] {
  return [
    { key: "downloaded", label: "Downloaded", detail: "Signed up with your link.", value: view.counts.downloaded },
    { key: "firstOrder", label: "First order", detail: "Paid for their first order.", value: view.counts.firstOrder },
    { key: "vouchersEarned", label: "Vouchers earned", detail: `Valid ${view.voucherDays} days.`, value: view.counts.vouchersEarned },
  ];
}

/** What the share sheet sends: one line, then the link unchanged. No amount. */
export function inviteFriendShareMessage(link: string): string {
  return `Get GRIDGO, the print shop app for Davao, with my link: ${link}`;
}

/** The Account row's line while the programme runs. */
export const INVITE_FRIEND_ROW_DETAIL = "Share your link. When a friend pays for their first order, you can each get a voucher";

/* --------------------------------------------------------------------------
   The claim at sign-up
   -------------------------------------------------------------------------- */

export type ClaimOutcome =
  /** Counted: the friend joined with the link. */
  | { kind: "counted" }
  /** GRIDGO refused the code; said once, plainly. Sign-up already happened. */
  | { kind: "refused"; message: string }
  /** The switch is off or the route does not exist: today's app, nothing said. */
  | { kind: "silent" }
  /** Network or server trouble: kept and tried again at the next launch. */
  | { kind: "retry" };

/** A plain line per refusal. None of them blocks anything: the account is already made. */
export function claimRefusalMessage(code: string): string | null {
  switch (code) {
    case "invalid_invite_code":
      return "GRIDGO could not find that invite code, so it was not counted.";
    case "referral_own_code":
      return "That is your own invite code, so it was not counted.";
    case "referral_already_claimed":
      return "Your account already joined with an invite code, so this one was not counted.";
    case "referral_account_not_new":
      return "Invite codes count only for new accounts, so this one was not counted.";
    case "referral_same_phone":
      return "This phone already has a GRIDGO account, so the invite was not counted.";
    case "invalid_tester_installation_id":
      return "GRIDGO could not count the invite on this phone.";
    default:
      return null;
  }
}

/** What a claim's answer means for the client. */
export function claimOutcome(result: { ok: true } | { ok: false; error: unknown }): ClaimOutcome {
  if (result.ok) return { kind: "counted" };
  const error = result.error;
  if (!(error instanceof ApiError)) return { kind: "retry" };
  if (error.status === 404 || error.status === 405) return { kind: "silent" };
  const code = typeof error.body === "object" && error.body && "error" in error.body ? String((error.body as { error: unknown }).error) : "";
  if (code === "invite_friend_off") return { kind: "silent" };
  const message = claimRefusalMessage(code);
  if (message) return { kind: "refused", message };
  if (error.status >= 500 || error.status === 401 || error.status === 429) return { kind: "retry" };
  return { kind: "refused", message: "GRIDGO could not count that invite code." };
}

/** The Home notice for a settled claim. */
export function claimNoticeCopy(outcome: Extract<ClaimOutcome, { kind: "counted" | "refused" }>): { title: string; body: string } {
  if (outcome.kind === "counted") {
    return {
      title: "You joined with a friend's link",
      body: "When you pay for your first order, you each get a voucher.",
    };
  }
  return { title: "Invite code not counted", body: outcome.message };
}
