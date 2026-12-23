import { useAuth, useClerk } from "@clerk/expo";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import * as api from "@/lib/api";
import { authFormIsOpen } from "@/lib/authFormOpen";
import { alreadyJoinedClerkSession, authCodeStepOpen, invalidateClerkGridgoSync, syncClerkToGridgo } from "@/lib/clerkGridgoSync";
import { heldSession, markSessionHeld } from "@/lib/heldSession";
import { onClerkLoadFailed, reloadClerk } from "@/lib/clerkReload";
import {
  awaitClerkSessionToken,
  CLERK_SSO_TOKEN_WAIT,
  clerkTokenProvider,
  releaseClerkSession,
  withTimeout,
  type ClerkGetToken,
} from "@/lib/clerkSignIn";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { CLERK_LAUNCH_WAIT_MS, joinRetryDelayMs, shouldRetryClerkJoin } from "@/lib/sessionResume";
import { useLoginFlow } from "@/store/loginFlow";
import { useSession } from "@/store/session";
import { useSignupFlow } from "@/store/signupFlow";

/**
 * Clerk owns identity; gridgo-api still owns the client projection and role.
 * This hook joins those boundaries once, above every route.
 */
export function useClerkApiSession(): void {
  const { getToken, isLoaded, isSignedIn, sessionId } = useAuth();
  const clerk = useClerk();
  const { signOut } = clerk;
  const clerkSyncNonce = useSession((state) => state.clerkSyncNonce);
  const signingOut = useSession((state) => state.signingOut);
  const loginStep = useLoginFlow((state) => state.step);
  const signupStep = useSignupFlow((state) => state.step);
  const syncedSessionId = useRef<string | null>(null);
  const clerkOwnerPresent = useRef(false);
  const wasSigningOut = useRef(false);
  const unreachable = useSession((state) => state.unreachable);
  // Attempts that ended without an answer since the last one that had it.
  const [failures, setFailures] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const clerkFailed = loadFailed && !isLoaded;
  const clerkRef = useRef(clerk);

  // Clerk recreates `getToken` (and can recreate `signOut`) on its own
  // schedule — on web about once a second while idle. Neither is a reason to
  // ask gridgo-api who the user is again: with them in the sync's deps, an
  // idle Home sent `/auth/me` every tick (#173). The effects below read the
  // newest functions through these refs and re-run only on session events.
  const getTokenRef = useRef(getToken);
  const signOutRef = useRef(signOut);
  useEffect(() => {
    getTokenRef.current = getToken;
    signOutRef.current = signOut;
    clerkRef.current = clerk;
  }, [clerk, getToken, signOut]);
  const latestGetToken = useCallback<ClerkGetToken>(
    (options) => getTokenRef.current(options),
    [],
  );
  const latestSignOut = useCallback((onSignedOut?: () => void) => signOutRef.current(onSignedOut), []);

  useEffect(() => {
    // Never rejects: the session store awaits this from `logout`,
    // and a Clerk "you are signed out" throw there used to stall sign-out.
    useSession.getState().registerIdentityLogout(async () => {
      await releaseClerkSession(signOut);
    });
    return () => useSession.getState().registerIdentityLogout(null);
  }, [signOut]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn && !sessionId) {
      api.setTokenProvider(null);
      return;
    }
    // Clerk's cached JWT, with a single forced mint only when the cache is
    // empty (a session that has just been swapped in) and one more only when
    // gridgo-api has answered 401 to a token we sent. `skipCache` on every
    // request was a Clerk FAPI round trip per API call — the multi-second
    // sign-in, and the throttled mints behind "GRIDGO never received an
    // identity token".
    // Do not null the provider in cleanup — Clerk recreates getToken often,
    // and that gap is how me/activate go out with no Bearer (the phone's
    // "session expired" on first paint). Keep a leftover sessionId's provider
    // too: login may adopt before useAuth().isSignedIn flips, and nulling here
    // would drop the Bearer. The provider also swallows Clerk's "you are
    // signed out" throw, so a request that races a sign-out fails as
    // unauthorized rather than as an uncaught identity error.
    api.setTokenProvider(clerkTokenProvider(latestGetToken));
  }, [latestGetToken, isLoaded, isSignedIn, sessionId]);

  // Clerk could not load, or is still trying: there is no session to read yet,
  // which is not the same as nobody being signed in. Said once, so a client who
  // has gone on to the sign-in form stays there, and only on a phone that held
  // a session: a signed-out visitor keeps the ordinary Welcome. Where that is
  // not known, or a form is already open, it is a note on Welcome instead.
  const loadedRef = useRef(isLoaded);
  useEffect(() => {
    loadedRef.current = isLoaded;
  }, [isLoaded]);
  useEffect(() => {
    let reported = false;
    let disposed = false;
    const report = async () => {
      if (reported || loadedRef.current) return;
      reported = true;
      const held = await heldSession();
      if (held === "none" || disposed || loadedRef.current) return;
      if (held === "held" && !authFormIsOpen()) {
        useSession.getState().loseConnection(CONNECTION_ERROR_MESSAGE);
      } else useSession.setState({ signInServiceDown: true });
    };
    const stopListening = onClerkLoadFailed(clerkRef.current, () => {
      setLoadFailed(true);
      setFailures((count) => count + 1);
      useSession.setState({ reconnecting: false });
      void report();
    });
    return () => {
      disposed = true;
      stopListening();
    };
  }, []);

  const triedNonce = useRef(clerkSyncNonce);
  useEffect(() => {
    if (!isLoaded) {
      // Try again while Clerk is down: load Clerk, and the join follows.
      if (clerkFailed && triedNonce.current !== clerkSyncNonce && !useSession.getState().reconnecting) {
        triedNonce.current = clerkSyncNonce;
        useSession.setState({ reconnecting: reloadClerk(clerkRef.current) });
      }
      return;
    }
    if (!isSignedIn && !sessionId) markSessionHeld(false);
    useSession.setState({ reconnecting: false, signInServiceDown: false });
    const current = useSession.getState();

    if (current.signingOut) {
      if (!wasSigningOut.current) {
        wasSigningOut.current = true;
        invalidateClerkGridgoSync();
      }
      if (!isSignedIn && !sessionId) {
        api.setTokenProvider(null);
        clerkOwnerPresent.current = false;
        syncedSessionId.current = null;
      }
      // Keep the latch until Sign in / Google / Sign up. Clerk reporting
      // signed-out here used to clear it, then a leftover session rebuilt the
      // client and flashed the ranking screen before Welcome.
      return;
    }
    wasSigningOut.current = false;

    // A refused identity (wrong app) already owns the login error. Joining
    // again would clear it and leave Signing you in up.
    if (current.error) return;

    // GRIDGO membership projection is authoritative; Clerk primary-role metadata
    // may name another membership of the same person.
    if (!isSignedIn && !sessionId) {
      if (clerkOwnerPresent.current) {
        invalidateClerkGridgoSync();
      }
      clerkOwnerPresent.current = false;
      syncedSessionId.current = null;
      if (current.source === "clerk" || current.pendingClerkProfile) current.clearSession();
      // A retry cut off by this answer leaves no wait behind either.
      else if (current.unreachable) useSession.setState({ unreachable: null, sessionWait: null });
      return;
    }
    // The form is up for somebody else. Their own sign-in lowers this.
    if (current.otherAccount) return;

    // A typed password / Google attempt is collecting a code. Do not join a
    // leftover Clerk identity to GRIDGO here — that leftover may be a rider
    // from the previous tap, and painting "email not available" onto the
    // code step is how a valid client email looked refused.
    // After a failed connection that code was accepted, so the join may go on.
    if (!current.unreachable && (loginStep !== "credentials" || signupStep !== "details")) return;

    clerkOwnerPresent.current = true;
    if (syncedSessionId.current && sessionId && syncedSessionId.current !== sessionId) {
      invalidateClerkGridgoSync();
      // Another Clerk session is not the account on screen. Let that account
      // go now, before the new session has a token: keeping it while the
      // join waited left one person's orders up under another's bearer, and a
      // slow token kept them there for good. Clerk itself is left signed in —
      // the join below, or the next return to the app, adopts whoever it is.
      const held = useSession.getState();
      if (held.source === "clerk" || held.pendingClerkProfile) held.releaseClerkProjection();
    }
    if (sessionId) syncedSessionId.current = sessionId;
    // A deliberately selected local API session owns the request bearer until
    // it signs out; do not overwrite it with a concurrent identity refresh.
    if (current.source === "legacy") return;
    if (current.source === "clerk" && current.user && alreadyJoinedClerkSession(sessionId)) return;

    let cancelled = false;
    let waitedOut = false;
    useSession.setState({ reconnecting: true });
    void (async () => {
      // Nothing in here may reject. This runs above every route on launch, and
      // an unhandled Clerk rejection is the Metro "Unable to authenticate /
      // You are signed out" flood that hides real errors.
      try {
        // Wait for the token rather than probing once — on first paint Clerk
        // often has the session before it has a JWT, and signing out there
        // would throw away a session that was about to work. This runs once
        // per launch / session change, not per request, so it can afford to
        // be more patient than the bearer path.
        const token = await withTimeout(
          awaitClerkSessionToken(latestGetToken, {
            ...CLERK_SSO_TOKEN_WAIT,
            stopped: () => cancelled || waitedOut,
          }),
          CLERK_LAUNCH_WAIT_MS,
        ).catch(() => null);
        waitedOut = true;
        if (cancelled || useSession.getState().otherAccount) return;
        if (!token) {
          // No JWT yet is not a dead session. A phone waking from the
          // background or a file picker, or a Clerk round trip that was slow
          // or offline, answers empty for a while; signing out here ended a
          // perfectly good session for good (#338). Clerk itself ends a
          // session it cannot refresh, and that reaches the signed-out leg
          // above. A leftover the person wants gone is cleared by their own
          // Sign in / Google / Sign up tap (`clearClerkSessionForNewAttempt`).
          // The join is tried again shortly, and when the app next comes to
          // the front.
          const session = useSession.getState();
          const covered = !session.unreachable && authCodeStepOpen();
          if (!session.pendingClerkProfile && !session.error && !session.loading && !covered) {
            session.loseConnection(CONNECTION_ERROR_MESSAGE);
          }
          return;
        }

        await syncClerkToGridgo({
          getToken: latestGetToken,
          signOut: latestSignOut,
          sessionId,
          background: true,
        });
      } catch {
        // The bridge already reported anything the person can act on.
      } finally {
        if (!cancelled) {
          useSession.setState({ reconnecting: false });
          setFailures((count) => (useSession.getState().unreachable ? count + 1 : 0));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    latestGetToken,
    latestSignOut,
    clerkFailed,
    isLoaded,
    isSignedIn,
    sessionId,
    clerkSyncNonce,
    signingOut,
    loginStep,
    signupStep,
  ]);

  // Coming back to the app (from a file picker, another app, a locked phone)
  // with Clerk still holding a session GRIDGO has not joined: join it now,
  // rather than leaving a signed-in client on Welcome until the next launch.
  const clerkSignedIn = isLoaded && Boolean(isSignedIn || sessionId);
  const clerkState = useRef({ clerkSignedIn, clerkFailed });
  useEffect(() => {
    clerkState.current = { clerkSignedIn, clerkFailed };
  }, [clerkSignedIn, clerkFailed]);
  const joinAgain = useCallback(() => {
    const session = useSession.getState();
    const retry = shouldRetryClerkJoin({
      ...clerkState.current,
      user: session.user,
      pendingClerkProfile: session.pendingClerkProfile,
      loading: session.loading,
      signingOut: session.signingOut,
      error: session.error,
      unreachable: session.unreachable,
      reconnecting: session.reconnecting,
      otherAccount: session.otherAccount,
      loginIdle: useLoginFlow.getState().step === "credentials",
      signupIdle: useSignupFlow.getState().step === "details",
    });
    if (retry) session.requestClerkSync();
    return retry;
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") joinAgain();
    });
    return () => subscription.remove();
  }, [joinAgain]);

  // The app has no connectivity events, so after a failed connection it asks
  // again on a widening wait, one attempt at a time, while it is in front.
  // Each attempt that ends without an answer moves `failures` and sets the next.
  const disconnected = Boolean(unreachable) || clerkFailed;
  useEffect(() => {
    if (!disconnected) return;
    const timer = setTimeout(() => {
      if (AppState.currentState === "background") return;
      // Another join is still running. Look again after it.
      if (!joinAgain()) setFailures((count) => count + 1);
    }, joinRetryDelayMs(Math.max(0, failures - 1)));
    return () => clearTimeout(timer);
  }, [disconnected, failures, joinAgain]);
}
