/**
 * Whether coming back to the app should join a Clerk session to GRIDGO again.
 *
 * Clerk can hold a live session that GRIDGO has not joined: the launch join
 * found no token yet (a phone waking up, a slow or offline Clerk round trip).
 * That session is the client's, so returning to the app retries the join
 * instead of leaving them on Welcome (#338). Nothing is retried that the
 * person or the platform has already answered: a sign-out, a refused identity
 * (`error`), a join already running, or a sign-in form collecting a code. A
 * failed connection (`unreachable`) is not an answer, so it is retried.
 */
export type ClerkJoinRetryState = {
  clerkSignedIn: boolean;
  /** Clerk itself could not load, so whether it holds a session is not known. */
  clerkFailed?: boolean;
  user: unknown;
  pendingClerkProfile: boolean;
  loading: boolean;
  signingOut: boolean;
  error: string | null;
  unreachable?: string | null;
  reconnecting?: boolean;
  otherAccount?: boolean;
  loginIdle: boolean;
  signupIdle: boolean;
};

export function shouldRetryClerkJoin(state: ClerkJoinRetryState): boolean {
  return (
    (state.clerkSignedIn || Boolean(state.clerkFailed)) &&
    state.user == null &&
    !state.pendingClerkProfile &&
    !state.loading &&
    !state.signingOut &&
    !state.error &&
    !state.reconnecting &&
    // Clerk may still load for the sign-in form; a kept session may not join.
    (!state.otherAccount || Boolean(state.clerkFailed)) &&
    // Only a finished sign-in can lose the connection, so its step is spent.
    (Boolean(state.unreachable) || (state.loginIdle && state.signupIdle))
  );
}

/** Waits between joins after a failed connection. The last one repeats. */
const JOIN_RETRY_DELAYS_MS = [3_000, 6_000, 12_000, 20_000] as const;

export function joinRetryDelayMs(failures: number): number {
  return JOIN_RETRY_DELAYS_MS[Math.min(failures, JOIN_RETRY_DELAYS_MS.length - 1)];
}

/** A launch that has waited this long for Clerk or its token has no connection. */
export const CLERK_LAUNCH_WAIT_MS = 15_000;
