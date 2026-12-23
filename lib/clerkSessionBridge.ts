/**
 * Join a live Clerk session to the GRIDGO client projection.
 *
 * `/auth/me` 401 on a verified Clerk JWT means unmapped, not "sign out".
 * Activate creates or links the client, then `/auth/me` is the source of truth.
 */

import {
  ApiError,
  type ClerkActivateInput,
  type EnrollmentConsentBody,
  isNetworkFailure,
  type User,
} from "@/lib/api";
import { CONNECTION_ERROR_MESSAGE, noteForDevelopers } from "@/lib/connectionError";
import { clientEmailUnavailableMessage, userFacingError } from "@/lib/copy";
import { isLegalRefusal } from "@/lib/legal";
import { needsClientProfile } from "@/lib/signup";

export type ClerkBridgeResult =
  | { kind: "adopt"; user: User; provisioned: boolean }
  | { kind: "needs_profile" }
  | { kind: "wrong_role"; role: string }
  | {
      kind: "error";
      message: string;
      signOut: boolean;
      /** GRIDGO gave no answer about this person, so the same join may be tried again. */
      unreachable?: true;
    };

export type ClerkBridgeDeps = {
  me: () => Promise<User>;
  activate: (input?: ClerkActivateInput) => Promise<User>;
  /** After activate writes gridgoRole, /auth/me needs a new JWT with that claim. */
  refreshToken?: () => Promise<string | null>;
  /**
   * Resolve a non-empty Clerk JWT before anything goes out, null when none
   * appeared. Without it a just-completed sign-in can send `/auth/me` and
   * activate with no Bearer at all, and gridgo-api answers both `401
   * unauthorized` — which used to reach the person as "your session expired".
   */
  awaitToken?: () => Promise<string | null>;
  profile?: ClerkActivateInput;
  /**
   * The sign-up agreement for an identity GRIDGO has not enrolled yet. When
   * given, activate never runs without it: null sends the person to Finish
   * signing up to tick the boxes, `legacy` is an API with no legal library.
   * Omitted keeps the old behaviour for callers that enroll some other way.
   */
  consent?: () => Promise<EnrollmentConsentBody | "legacy" | null>;
};

/** Which call failed. A 401 means opposite things on each. */
type BridgeStage = "me" | "activate";

const PROFILE_UNAVAILABLE =
  "Your sign-in worked, but GRIDGO could not load your account. Try again.";

export function isUnmappedAuthError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function errorCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (typeof error.body === "object" && error.body && "error" in error.body) {
    return String((error.body as { error: string }).error);
  }
  return error.message || null;
}

function roleFromError(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (typeof error.body === "object" && error.body && "role" in error.body) {
    return String((error.body as { role: string }).role);
  }
  return undefined;
}

function isProfileRequiredError(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  const code = errorCode(error);
  return (
    code === "invalid_account_type" ||
    code === "organization_name_required" ||
    code === "name_required" ||
    code === "profile_incomplete"
  );
}

function activateUnavailableMessage(): string {
  return "Your sign-in worked, but GRIDGO cannot set up your account right now. Try again later, or sign in with email.";
}

/**
 * Clerk finished but never handed GRIDGO a token to send.
 *
 * Not an expiry: Clerk is signed in this second. Signing out of Clerk is the
 * only thing the person can do that changes the outcome, so say that. A client
 * has never heard of Clerk or an identity token, so neither is named.
 */
export const clerkTokenUnavailableMessage =
  "GRIDGO could not finish signing you in. Sign out and try again.";

/**
 * Both `/auth/me` and activate refused a token that Clerk had just issued, so
 * the API verified nothing — an unknown authorized party, the wrong Clerk
 * instance, or a clock that disagrees. Again: the Clerk session is live, so
 * "sign in again" is advice the person cannot follow.
 */
export function clerkVerificationRejectedMessage(): string {
  return "GRIDGO could not verify your sign-in. Sign out and try again.";
}

/** No answer about the person: GRIDGO is down, overloaded or too slow. */
function isUnavailable(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status >= 500 || error.status === 408 || error.status === 429)
  );
}

function mapFailure(error: unknown, stage: BridgeStage): ClerkBridgeResult {
  if (isNetworkFailure(error)) {
    noteForDevelopers(`bridge ${stage}`, error);
    return { kind: "error", message: CONNECTION_ERROR_MESSAGE, signOut: false, unreachable: true };
  }
  // GRIDGO refused the agreement itself (a version changed, a box missing).
  // Enrollment did not commit, so ask for it again on Finish signing up.
  if (stage === "activate" && isLegalRefusal(error)) {
    return { kind: "needs_profile" };
  }
  if (stage === "activate" && error instanceof ApiError && error.status === 401) {
    return { kind: "error", message: clerkVerificationRejectedMessage(), signOut: false };
  }
  if (error instanceof ApiError && error.status === 403) {
    return { kind: "wrong_role", role: roleFromError(error) ?? "" };
  }
  if (error instanceof ApiError && error.status === 404) {
    return { kind: "error", message: activateUnavailableMessage(), signOut: false };
  }
  if (isProfileRequiredError(error)) {
    return { kind: "needs_profile" };
  }
  return {
    kind: "error",
    message: userFacingError(error, PROFILE_UNAVAILABLE),
    signOut: false,
    ...(isUnavailable(error) ? { unreachable: true as const } : {}),
  };
}

function decideUser(user: User, provisioned: boolean): ClerkBridgeResult {
  if (user.role !== "client") return { kind: "wrong_role", role: user.role };
  if (needsClientProfile(user)) return { kind: "needs_profile" };
  return { kind: "adopt", user, provisioned };
}

export async function bridgeClerkToGridgo(deps: ClerkBridgeDeps): Promise<ClerkBridgeResult> {
  let user: User | null = null;
  let provisioned = false;

  // No request leaves without a Bearer. An unauthenticated `/auth/me` is an
  // ordinary `401 unauthorized`, indistinguishable from an unmapped identity,
  // so the bridge would "activate" with no Bearer either and read the second
  // 401 as a dead session.
  if (deps.awaitToken && !(await deps.awaitToken())) {
    return { kind: "error", message: clerkTokenUnavailableMessage, signOut: false };
  }

  try {
    user = await deps.me();
  } catch (error) {
    if (!isUnmappedAuthError(error)) return mapFailure(error, "me");
    // GRIDGO enrolls nobody who has not agreed to its terms. An identity with
    // no agreement on hand — Google, or an app restarted mid sign-up — goes to
    // Finish signing up, where the same boxes as the sign-up form are asked.
    let legalConsent: EnrollmentConsentBody | undefined;
    if (deps.consent) {
      const held = await deps.consent();
      if (!held) return { kind: "needs_profile" };
      if (held !== "legacy") legalConsent = held;
    }
    try {
      const created = await deps.activate({
        ...(deps.profile ?? {}),
        ...(legalConsent ? { legalConsent } : {}),
      });
      provisioned = true;
      if (deps.refreshToken) await deps.refreshToken();
      try {
        user = await deps.me();
      } catch {
        user = created;
      }
    } catch (activateError) {
      return mapFailure(activateError, "activate");
    }
  }

  if (!user) {
    return {
      kind: "error",
      message: PROFILE_UNAVAILABLE,
      signOut: false,
    };
  }

  return decideUser(user, provisioned);
}

export function wrongRoleMessage(_role: string): string {
  return clientEmailUnavailableMessage;
}
