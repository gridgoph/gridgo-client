import { setPreviewAccount } from "@/store/designPreview";
import { invalidatePrivateFiles } from "@/lib/privateFileScope";
import { clearExpressReceipts, useQrShown } from "@/store/expressReceipt";
import { useCashRepayment } from "@/store/cashRepayment";
import { useAddressDeletion } from "@/store/addressDeletion";
import { useApproval } from "@/store/approval";
import { useNewTotals } from "@/store/newTotals";
import { useSupportChatStore } from "@/store/supportChat";
import { useRefundDraft } from "@/store/refundDraft";
import { useProblemReport } from "@/store/problemReport";
import { useArtworkRights } from "@/store/artworkRights";
import { useArtworkDeletion } from "@/store/artworkDeletion";
import { useArtworkAttachments } from "@/store/artworkAttachments";
import { useMyFiles } from "@/store/myFiles";
import { useCoverSpine } from "@/store/coverSpine";
import { useExpress } from "@/store/express";
import { useExpressGroup } from "@/store/expressGroup";
import { useGroupCheckout } from "@/store/groupCheckout";
import { claimAppleRevocation, forgetAppleRevocation, useAccountDeletion } from "@/store/accountDeletion";
import { useCart } from "@/store/cart";
import { useListingDraft } from "@/store/listingDraft";
import {
  useCashPayment, useChangePayment, useCheckoutPayment, useExpressPayment, useOrderPayment, usePinPayment,
} from "@/store/checkoutPayment";
import { useHandoverActions } from "@/store/handoverActions";
import { useNotifications } from "@/store/notifications";
import { useQuotes } from "@/store/quotes";
import { useSampleBatches } from "@/store/sampleBatches";
import { useVouchers } from "@/store/vouchers";
import { usePromotions } from "@/store/promotions";
import { useSurvey } from "@/store/survey";
import { useOrderShare } from "@/store/orderShare";
import { useCheckoutExit } from "@/store/checkoutExit";
import { useFoundingTester } from "@/store/foundingTester";
import { usePlayOptin } from "@/store/playOptin";
import { useTesterProgram } from "@/store/testerProgram";
import { useReorderJob } from "@/store/reorderJob";
import { useOrderRanking } from "@/store/orderRanking";
import { setLiveOwner } from "@/lib/live";
import { clearRecentOrders } from "@/lib/recentOrders";
import { useInviteClaim } from "@/store/inviteClaim";
import { useOrderLinks } from "@/store/oneOrderLinks";
import { useOrderResume } from "@/store/orderResume";
import { usePendingPage } from "@/store/pendingPage";
import { usePickerResume } from "@/store/pickerResume";
import { markSignupPending } from "@/store/signupFlow";
import { usePriorities } from "@/store/priorities";
import { usePrivacyRequests } from "@/store/privacyRequests";
import { clearRequestStepPrefetch } from "@/lib/requestStepPrefetch";
import { useLegalConsent } from "@/store/legalConsent";
import { clearBoardCache } from "@/lib/shopBoards";
import { clearListingCache } from "@/lib/listingCache";
import { clearMatchPrefetch } from "@/lib/matchPrefetch";
import { clearMatchSelections } from "@/lib/matchSelection";
import { create } from "zustand";

import type { User } from "@/lib/api";
import * as api from "@/lib/api";
import { accountHoldFromForbidden } from "@/lib/accountHold";
import { CLERK_SIGNOUT_TIMEOUT_MS, withTimeout } from "@/lib/clerkSignIn";
import { clientEmailUnavailableMessage, userFacingError } from "@/lib/copy";
import { markSessionHeld } from "@/lib/heldSession";
import { sessionWaitHold } from "@/lib/sessionWait";
import { signupInput, type SignupFields } from "@/lib/signup";
import { usePush, serializeDeviceMutation } from "@/store/push";

/** Expected role for this binary — mismatched login is rejected. */
export const APP_ROLE = "client" as const;

/** Do not wait on a hung API before the signed-in area is already gone. */
export const LOGOUT_API_TIMEOUT_MS = 2500;

type SessionState = {
  user: User | null;
  source: "legacy" | "clerk" | null;
  loading: boolean;
  error: string | null;
  /**
   * What to say when GRIDGO or Clerk gave no answer to the last join. Kept
   * apart from `error`, which is a refusal and stops later joins.
   */
  unreachable: string | null;
  /** The launch bridge is trying that join again. */
  reconnecting: boolean;
  /**
   * Clerk could not load, and either this phone does not yet know whether
   * somebody was signed in or a form is open. A note on Welcome, not a screen.
   */
  signInServiceDown: boolean;
  /** The client left the unreachable screen to sign in as someone else. */
  otherAccount: boolean;
  /** Clerk is signed in but GRIDGO still needs account type (Google / unmapped). */
  pendingClerkProfile: boolean;
  /** True after activate created this session's client. Landing is Home; Settings still offers onboarding. */
  justProvisioned: boolean;
  /**
   * Local session is gone and Clerk sign-out may still be in flight.
   * The Clerk→GRIDGO bridge must not restore the previous person.
   * Cleared only by the next Sign in / Google / Sign up tap, never by Clerk
   * reporting signed-out — that flicker is how ranking flashed before Welcome.
   */
  signingOut: boolean;
  /**
   * Google browser-SSO has started and the native callback may still adopt.
   * Independent of `loading` so `endClerkSync` cannot dump onto Welcome.
   */
  ssoInFlight: boolean;
  /** Designed identity wait. Independent of the adopt latch. */
  sessionWait: "in" | "out" | null;
  /** Bump to retry the Clerk → API bridge without starting SSO again. */
  clerkSyncNonce: number;
  login: (email: string, password: string) => Promise<void>;
  /** Create a client account and sign straight into it. */
  signUp: (fields: SignupFields) => Promise<void>;
  logout: () => Promise<void>;
  /** Domain identity projected after Clerk has issued a session token. */
  adoptClerkUser: (user: User, options?: { provisioned?: boolean }) => void;
  /**
   * Replace the account projection in place, leaving identity alone.
   *
   * For a screen that has just corrected the account and already holds
   * GRIDGO's answer. It is not a sign-in: it never touches `source`, and it
   * does nothing when nobody is signed in, so a late response cannot resurrect
   * a session that has since been signed out.
   */
  setUser: (user: User) => void;
  /**
   * Re-read the account. Account does this every time it comes back into view,
   * because the screen that corrects the name is one tap away and this card is
   * where a wrong one gets noticed.
   */
  refresh: (options?: { joinPending?: boolean }) => Promise<void>;
  beginClerkSync: (options?: { google?: boolean }) => void;
  /** Google cancelled, failed, or adopted — Welcome may show again. */
  clearSsoInFlight: () => void;
  clearSessionWait: () => void;
  /**
   * The Clerk → GRIDGO sync that owned `loading` is no longer running.
   *
   * `beginClerkSync` raises `loading`, and only a *result* used to lower it —
   * so a sync that was superseded, invalidated by sign-out, or interrupted by
   * Fast Refresh left `loading: true` with nothing alive to turn it off. The
   * store survives Fast Refresh, so that stuck flag outlived the screen that
   * caused it and read as "Signing in…" on a Sign In nobody could tap again.
   *
   * Idempotent, and it touches nothing but `loading`: it says the wait is
   * over, never who is signed in.
   */
  endClerkSync: () => void;
  failClerkSync: (message: string) => void;
  /** No answer from GRIDGO or Clerk. The session, basket and drafts stay. */
  loseConnection: (message: string) => void;
  /** Show the sign-in choices. Nothing is signed out until a new sign-in starts. */
  chooseAnotherAccount: () => void;
  needClerkProfile: () => void;
  requestClerkSync: () => void;
  clearJustProvisioned: () => void;
  registerIdentityLogout: (logout: (() => Promise<void>) | null) => void;
  /** Drop the in-memory user. Routing reacts via Stack.Protected — no router calls here. */
  clearSession: () => void;
  /**
   * Let go of the account on screen without signing out of Clerk: Clerk now
   * holds another session, or GRIDGO no longer maps this identity
   * (`unmapped_identity`). The account's stores reset with `user`, and the
   * Clerk bridge answers for whoever Clerk holds now — `rejoin` asks it to.
   */
  releaseClerkProjection: (options?: { rejoin?: boolean }) => void;
  clearError: () => void;
  finishSigningOut: () => void;
};

let accountReadSequence = 0;
let pendingAccount: { sequence: number; read: Promise<void> } | null = null;
let identityLogout: (() => Promise<void>) | null = null;

export const useSession = create<SessionState>((set) => ({
  user: null,
  source: null,
  loading: false,
  error: null,
  unreachable: null,
  reconnecting: false,
  signInServiceDown: false,
  otherAccount: false,
  pendingClerkProfile: false,
  justProvisioned: false,
  signingOut: false,
  ssoInFlight: false,
  sessionWait: null,
  clerkSyncNonce: 0,
  clearSsoInFlight: () => set({ ssoInFlight: false, sessionWait: null }),
  clearSessionWait: () => set({ sessionWait: null }),
  clearError: () => set({ error: null }),
  finishSigningOut: () => set({ signingOut: false }),
  clearSession: () =>
    set((state) => {
      // Fire-and-forget, so a Clerk failure cannot leave the app signed in;
      // the registered logout is the one that swallows "already signed out".
      if (state.source === "clerk")
        void identityLogout?.().catch(() => undefined);
      return {
        user: null,
        source: null,
        loading: false,
        unreachable: null,
        otherAccount: false,
        pendingClerkProfile: false,
        justProvisioned: false,
        signingOut: false,
        ssoInFlight: false,
        sessionWait: null,
      };
    }),
  releaseClerkProjection: (options) =>
    set((state) => ({
      user: null,
      source: null,
      loading: false,
      unreachable: null,
      otherAccount: false,
      pendingClerkProfile: false,
      justProvisioned: false,
      ssoInFlight: false,
      sessionWait: null,
      ...(options?.rejoin ? { error: null, clerkSyncNonce: state.clerkSyncNonce + 1 } : {}),
    })),
  adoptClerkUser: (user, options) =>
    set((state) =>
      state.signingOut
        ? {}
        : {
            user,
            source: "clerk",
            loading: false,
            error: null,
            unreachable: null,
            otherAccount: false,
            pendingClerkProfile: false,
            justProvisioned: Boolean(options?.provisioned),
            signingOut: false,
            ssoInFlight: false,
            sessionWait: null,
          },
    ),
  setUser: (user) => {
    accountReadSequence++;
    set((state) => (state.user?.id === user.id ? { user } : {}));
  },
  refresh: ({ joinPending = false } = {}) => {
    if (joinPending && pendingAccount?.sequence === accountReadSequence) return pendingAccount.read;
    const ownerId = useSession.getState().user?.id;
    if (!ownerId) return Promise.resolve();
    const sequence = ++accountReadSequence;
    const read = (async () => {
      try {
        const user = await api.getAccount();
        if (sequence !== accountReadSequence) return;
        // Signing out while this was in flight wins. Restoring the previous
        // person here is the same bug the launch bridge guards `signingOut` for.
        useSession.setState((state) =>
          state.user?.id === user.id ? { user } : {},
        );
      } catch (error) {
        if (sequence !== accountReadSequence) return;
        // A 401 goes through the unauthorized handler, and anything else but a
        // 403 leaves the account as last known rather than emptying the card
        // because one request did not land.
        applyForbidden(error, ownerId);
      }
    })().finally(() => {
      if (pendingAccount?.sequence === sequence) pendingAccount = null;
    });
    pendingAccount = { sequence, read };
    return read;
  },
  beginClerkSync: (options) =>
    set((state) =>
      state.signingOut
        ? {}
        : {
            loading: true,
            error: null,
            otherAccount: false,
            sessionWait: "in",
            ...(options?.google ? { ssoInFlight: true } : {}),
          },
    ),
  endClerkSync: () => set((state) => (state.loading ? { loading: false } : {})),
  failClerkSync: (message) =>
    set({
      user: null,
      source: null,
      loading: false,
      error: message,
      unreachable: null,
      pendingClerkProfile: false,
      signingOut: false,
      ssoInFlight: false,
      sessionWait: null,
    }),
  loseConnection: (message) =>
    set((state) =>
      state.signingOut || state.user || state.otherAccount
        ? {}
        : { loading: false, unreachable: message, ssoInFlight: false, sessionWait: null },
    ),
  // The retry this leaves behind is abandoned, so its wait goes with it.
  chooseAnotherAccount: () =>
    set({
      unreachable: null,
      otherAccount: true,
      error: null,
      loading: false,
      ssoInFlight: false,
      sessionWait: null,
    }),
  needClerkProfile: () =>
    set((state) =>
      state.signingOut
        ? {}
        : {
            pendingClerkProfile: true,
            loading: false,
            error: null,
            unreachable: null,
            ssoInFlight: false,
            sessionWait: null,
          },
    ),
  requestClerkSync: () =>
    set((state) => ({ clerkSyncNonce: state.clerkSyncNonce + 1, error: null })),
  clearJustProvisioned: () => set({ justProvisioned: false }),
  registerIdentityLogout: (logout) => {
    identityLogout = logout;
  },
  login: async (email, password) => {
    set({ loading: true, error: null, signingOut: false, sessionWait: "in" });
    try {
      const { user } = await api.login(email, password);
      if (user.role !== APP_ROLE) {
        await api.logout();
        // Same terminal state as sign-out / 401: no user. Root Stack.Protected
        // keeps the signed-in area unreachable; we stay on login with an error.
        set({
          user: null,
          loading: false,
          error: clientEmailUnavailableMessage,
          sessionWait: null,
        });
        return;
      }
      set({ user, source: "legacy", loading: false, sessionWait: null });
    } catch (e) {
      const message =
        e instanceof api.ApiError && e.status === 401
          ? "Wrong email or password."
          : userFacingError(e, "Could not sign in. Check your connection and try again.");
      set({ loading: false, error: message, sessionWait: null });
    }
  },
  signUp: async (fields) => {
    set({ loading: true, error: null, signingOut: false, sessionWait: "in" });
    try {
      // The API returns a live token, so a new client lands inside the app
      // rather than being asked to type the password they just chose. Role is
      // always `client` here: this binary offers no other kind of account.
      const { user } = await api.signupClient(signupInput(fields));
      set({ user, source: "legacy", loading: false, sessionWait: null });
    } catch (e) {
      set({
        loading: false,
        sessionWait: null,
        error: userFacingError(
          e,
          "Could not create the account. Check your details and try again.",
        ),
      });
    }
  },
  logout: async () => {
    // Leave the signed-in area first. Waiting on `/auth/logout` or Clerk
    // used to keep Account up for tens of seconds when the API was slow or
    // unreachable, and a leftover Clerk session could then be adopted as
    // whoever signed in last — not the next email typed.
    const deviceToken = usePush.getState().token;
    const identity = identityLogout;
    const bearer = api.captureLogoutBearer();
    const serverLogout = withTimeout(
      serializeDeviceMutation(() =>
        withTimeout(api.logout(deviceToken, bearer), LOGOUT_API_TIMEOUT_MS),
      ),
      LOGOUT_API_TIMEOUT_MS,
    ).catch(() => undefined);
    api.setToken(null);
    const startedAt = Date.now();
    set({
      user: null,
      source: null,
      loading: false,
      unreachable: null,
      otherAccount: false,
      pendingClerkProfile: false,
      justProvisioned: false,
      signingOut: true,
      ssoInFlight: false,
      sessionWait: "out",
      error: null,
    });
    usePush.setState({ claimed: false, busy: false });
    await serverLogout;
    await withTimeout(identity?.() ?? Promise.resolve(), CLERK_SIGNOUT_TIMEOUT_MS).catch(() => undefined);
    // The authenticated endpoint already leaves this installation unclaimed.
    if (!useSession.getState().user) usePush.setState({ claimed: false, busy: false });
    await sessionWaitHold(startedAt);
    if (useSession.getState().signingOut) useSession.setState({ sessionWait: null });
  },
}));

/**
 * GRIDGO's 403 on the signed-in account: a held account keeps its session so
 * SessionShell can say why and offer Sign out; any other 403 clears it.
 * Anything that is not a 403 is left alone.
 */
function applyForbidden(error: unknown, ownerId: string): void {
  if (!(error instanceof api.ApiError) || error.status !== 403) return;
  if (useSession.getState().user?.id !== ownerId) return;
  const hold = accountHoldFromForbidden(error.body);
  if (hold) {
    useSession.setState((state) =>
      state.user?.id === ownerId ? { user: { ...state.user, ...hold } } : {},
    );
    return;
  }
  useSession.getState().clearSession();
}

/** One re-check answers a burst of refusals, and a refusal loop asks at most this often. */
export const SESSION_RECHECK_INTERVAL_MS = 30_000;
let recheckInFlight = false;
let lastRecheckAt = -Infinity;

/** GRIDGO verified the Clerk token and has no account for it (gridgo-api `src/auth.js`). */
function isUnmappedIdentity(error: unknown): boolean {
  return (
    error instanceof api.ApiError &&
    error.status === 401 &&
    (error.body as { error?: unknown } | null)?.error === "unmapped_identity"
  );
}

/**
 * Ask GRIDGO who is signed in, without leaving the screen the client is on.
 *
 * Only a confirmed answer ends the session: another person or role, a 403, or
 * `unmapped_identity` — GRIDGO checked the token and holds no account for it,
 * so the account on screen goes and the bridge asks again (Finish signing up,
 * or the login screen's recovery). A plain `401 unauthorized` on a token Clerk
 * has just minted, a network failure and a 5xx are not an answer about the
 * session — Clerk is, and when Clerk's session truly ends `useClerkApiSession`
 * clears this one on its signed-out leg.
 */
async function recheckClerkSession(): Promise<void> {
  const ownerId = useSession.getState().user?.id;
  if (!ownerId || recheckInFlight) return;
  if (Date.now() - lastRecheckAt < SESSION_RECHECK_INTERVAL_MS) return;
  recheckInFlight = true;
  lastRecheckAt = Date.now();
  try {
    const user = await api.me({ ignoreUnauthorized: true });
    const current = useSession.getState();
    if (current.user?.id !== ownerId) return;
    if (user.id !== ownerId || user.role !== APP_ROLE) {
      current.clearSession();
      return;
    }
    current.setUser(user);
  } catch (error) {
    if (isUnmappedIdentity(error)) {
      const current = useSession.getState();
      if (current.user?.id === ownerId) current.releaseClerkProjection({ rejoin: true });
      return;
    }
    applyForbidden(error, ownerId);
  } finally {
    recheckInFlight = false;
  }
}

/** Test seam: forget the last re-check so the next refusal asks again. */
export function resetSessionRecheck(): void {
  recheckInFlight = false;
  lastRecheckAt = -Infinity;
}

// A mid-session 401 is not a sign-out (#338). `request()` has already spent
// one freshly minted Clerk token on it, so a refusal that reaches here came
// from gridgo-api, not from an expired Clerk session: a key it could not
// fetch, a slow clock, a moment of downtime. Dropping `user` for that remounted
// the whole navigator onto Welcome and reset every per-account store — the
// listing being chosen, the artwork just picked, the match — and a re-join
// that then met one more transient error left the client on the sign-in form.
// So a Clerk session keeps its user and its place and is re-checked quietly.
// It must not sign out of Clerk either; that is what trapped people on
// "Sign in again".
api.onUnauthorized(() => {
  const current = useSession.getState();
  if (current.user && current.source === "clerk") {
    void recheckClerkSession();
    return;
  }
  if (current.source === "legacy" || current.user) {
    current.clearSession();
    return;
  }
  // No client adopted yet (a join or Finish signing up in flight): drop the
  // half-made projection and let the Clerk bridge join again.
  useSession.setState((state) => ({
    user: null,
    loading: false,
    pendingClerkProfile: false,
    justProvisioned: false,
    signingOut: false,
    ssoInFlight: false,
    sessionWait: null,
    error: null,
    clerkSyncNonce: state.clerkSyncNonce + 1,
  }));
});

// Synchronous identity boundary: old inbox data is gone before new screens render.
useSession.subscribe((state, previous) => {
  if (state.user !== previous.user) accountReadSequence++;
  if (state.user?.id !== previous.user?.id || state.user?.role !== previous.user?.role ||
      (state.user?.accountStatus ?? "active") !== (previous.user?.accountStatus ?? "active") ||
      state.signingOut !== previous.signingOut) {
    setPreviewAccount(state.signingOut ? null : state.user);
  }
  if ((state.signingOut && !previous.signingOut) || state.user?.id !== previous.user?.id) {
    invalidatePrivateFiles();
    usePrivacyRequests.getState().reset();
    useAccountDeletion.getState().reset();
    // Rights, signatures and sample photos are decisions by this client only.
    useApproval.getState().reset();
    useSupportChatStore.getState().setOpener(null);
    useNewTotals.getState().reset();
    useSampleBatches.getState().reset();
    useRefundDraft.getState().reset();
    useProblemReport.getState().reset();
    useArtworkRights.setState({ agreed: {} });
    // These confirmations contain names, addresses and private file IDs.
    useAddressDeletion.setState(useAddressDeletion.getInitialState(), true);
    useArtworkDeletion.setState(useArtworkDeletion.getInitialState(), true);
    // Some forms reuse a fixed key (e.g. "express"). Drop both the images
    // and their upload generations before another account can bind that key.
    for (const draft of [useCashPayment, useChangePayment, useCheckoutPayment, useExpressPayment, useOrderPayment, usePinPayment]) {
      draft.getState().clearAll();
    }
    clearExpressReceipts();
    useCashRepayment.getState().reset();
    // A restored login can recover an invitation. An account swap or sign-out cannot.
    useExpressGroup.getState().reset(!state.signingOut && !previous.user);
    useGroupCheckout.getState().reset();
  }
  if (state.signingOut && !previous.signingOut) markSessionHeld(false);
  // The basket goes on a real sign-out, and when a different account signs in
  // (`claim`). An empty `user` alone is neither: every launch starts with one
  // while the session restores, and forgetting the basket then is #150.
  if (state.signingOut && !previous.signingOut) useCart.getState().reset();
  // Apple's held code and result belong to the identity: a sign-out, or Clerk
  // reporting the session gone, ends it. A mid-session 401 keeps `source`, so
  // the same person signing in again still finds them.
  if ((state.signingOut && !previous.signingOut) || (previous.source && !state.source))
    forgetAppleRevocation();
  // So does the order a client was on: the next person never opens it.
  if (state.signingOut && !previous.signingOut) useOrderResume.getState().reset();
  // And a page a link is still waiting to open, however that account left.
  if (
    (state.signingOut && !previous.signingOut) ||
    (state.otherAccount && !previous.otherAccount) ||
    (previous.user && state.user?.id !== previous.user.id)
  )
    usePendingPage.getState().clear();
  // And which request each finished order came from.
  if (state.signingOut && !previous.signingOut) useOrderLinks.getState().reset();
  // A step saved behind a picker belongs to the person who opened it (gridgo-client#548).
  if (state.signingOut && !previous.signingOut) usePickerResume.getState().signedOut();
  // What a client was shown to pay is kept per account across launches (review of #558): a real
  // sign-out forgets it, another account keeps only its own, the same account keeps all of it.
  if (state.signingOut && !previous.signingOut) useQrShown.getState().forAccount(null);
  const id = state.user?.id ?? null;
  usePickerResume.getState().setOwner(state.signingOut ? null : id);
  // Invite a friend: a new account sends the code it signed up with, once (gridgo-api#596).
  if (id && id !== (previous.user?.id ?? null) && !state.signingOut)
    void useInviteClaim.getState().accountArrived(state.user);
  if (id === (previous.user?.id ?? null)) {
    // The Founding Tester label just arrived (a survey, a resume, a handover):
    // its voucher is in the wallet now, so the wallet is read again with it.
    const awardedAt = state.user?.foundingTester?.awardedAt ?? null;
    if (id && awardedAt && awardedAt !== (previous.user?.foundingTester?.awardedAt ?? null))
      void useVouchers.getState().load();
    return;
  }
  // The launch hook resets on sign-out. A direct account swap skips that leg.
  if (id && previous.user) usePriorities.getState().reset();
  if (id) {
    markSignupPending(false);
    if (state.source === "clerk" && !state.signingOut) markSessionHeld(true);
    useQrShown.getState().forAccount(id);
    useCart.getState().claim(id);
    claimAppleRevocation(id);
  }
  useHandoverActions.getState().reset();
  // Uploads in flight belong to the account that started them.
  useArtworkAttachments.getState().reset();
  useMyFiles.getState().reset();
  useCoverSpine.getState().reset();
  if (previous.user) useLegalConsent.getState().reset();
  clearRequestStepPrefetch();
  clearBoardCache();
  clearRecentOrders();
  if (previous.user) useExpress.getState().reset();
  clearListingCache();
  useListingDraft.getState().clear();
  // A match and its pick tokens are bound to the client who asked; another
  // account's would be refused, and a job's re-rank is that client's answer.
  clearMatchPrefetch();
  clearMatchSelections();
  useOrderRanking.getState().clear();
  useReorderJob.getState().clear();
  useNotifications.getState().setOwner(id);
  useVouchers.getState().reset();
  useQuotes.getState().reset();
  // A new sign-in brings the claim sheet back while there is one to claim.
  usePromotions.getState().reset();
  useSurvey.getState().reset();
  useOrderShare.getState().reset();
  useCheckoutExit.getState().reset();
  useFoundingTester.getState().resetAccount();
  useTesterProgram.getState().reset();
  usePlayOptin.getState().reset();
  // The installation goes with every account that signs in on it. Invites
  // and the reward celebration wait on `installation` settling
  // (gridgo-api docs/FOUNDING_TESTER_API.md).
  if (id) void useFoundingTester.getState().registerInstallation();
  setLiveOwner(id);
});
