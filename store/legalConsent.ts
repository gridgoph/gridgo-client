import { create } from "zustand";

import * as api from "@/lib/api";
import type { LegalVersion } from "@/lib/api";
import {
  type LegalGateStatus,
  isLegalVersionChanged,
  LEGAL_VERSION_CHANGED,
} from "@/lib/legal";
import { legalContext } from "@/lib/legalContext";

/**
 * Whether the signed-in client still has terms to agree to
 * (`GET /me/legal/pending`), read on every sign-in and every return to the app.
 *
 * - `unknown` — not read yet for this account. The landing ladder waits on it
 *   rather than painting Home and then snatching it away.
 * - `blocked` — a document is waiting. Ordinary navigation is closed and the
 *   agreement screen is the only way on; legal text, privacy requests and
 *   sign-out stay open.
 * - `clear` — GRIDGO confirmed nothing is waiting for this client.
 * - `slow` — the initial read is still running; retry is available.
 * - `unavailable` — confirmation failed; offer retry.
 */
export type { LegalGateStatus };

type LegalConsentState = {
  userId: string | null;
  status: LegalGateStatus;
  pending: LegalVersion[];
  notices: LegalVersion[];
  accepting: boolean;
  error: string | null;
  /** Never throws. */
  load: (userId: string) => Promise<void>;
  /** Agree to every pending version on screen. True when nothing is left. */
  accept: () => Promise<boolean>;
  reset: () => void;
};

const initial = {
  userId: null,
  status: "unknown" as LegalGateStatus,
  pending: [] as LegalVersion[],
  notices: [] as LegalVersion[],
  accepting: false,
  error: null,
};

let ownerGeneration = 0;
let generation = 0;
let inflight: { userId: string; promise: Promise<void> } | null = null;

/** Offer a retry after this wait. A late answer still counts until the next attempt. */
export const LEGAL_FIRST_READ_MS = 5_000;

function consentStatus(answer: api.LegalPending): LegalGateStatus {
  if (!Array.isArray(answer.pending)) return "unavailable";
  if (answer.blocking === false && answer.pending.length === 0) return "clear";
  if (answer.blocking === true && answer.pending.length) return "blocked";
  return "unavailable";
}

export const useLegalConsent = create<LegalConsentState>((set, get) => ({
  ...initial,

  load: (userId) => {
    if (inflight?.userId === userId) return inflight.promise;
    // A different account starts from nothing: another person's answer must
    // never open, or close, this one's app.
    if (get().userId !== userId) {
      ownerGeneration++;
      set({ ...initial, userId });
    }
    const read = ++generation;
    const current = () => read === generation && get().userId === userId;
    if (get().status === "unavailable" || get().status === "slow") set({ status: "unknown" });
    // Only a definitive response changes a confirmed session. Losing the
    // network on return from a picker must not remove the open order.
    const unavailable = () => {
      if (get().status !== "clear") set({ status: "unavailable" });
    };
    const retryTimer = setTimeout(() => {
      if (!current()) return;
      inflight = null;
      if (get().status === "unknown") set({ status: "slow" });
    }, LEGAL_FIRST_READ_MS);
    const promise = (async () => {
      try {
        const answer = await api.getLegalPending();
        if (!current()) return;
        const status = consentStatus(answer);
        if (status === "unavailable") {
          unavailable();
          return;
        }
        set({
          status,
          pending: answer.pending ?? [],
          notices: answer.notices ?? [],
        });
      } catch {
        if (current()) unavailable();
      } finally {
        clearTimeout(retryTimer);
        if (current()) inflight = null;
      }
    })();
    inflight = { userId, promise };
    return promise;
  },

  accept: async () => {
    const { pending, accepting, userId, status } = get();
    if (accepting || !userId || status !== "blocked" || !pending.length) return false;
    const owner = ownerGeneration;
    const current = () => owner === ownerGeneration;
    set({ accepting: true, error: null });
    try {
      const context = await legalContext();
      if (!current()) return false;
      const answer = await api.acceptLegalVersions(pending.map((doc) => doc.id), context);
      if (!current()) return false;
      // An older pending read cannot supersede the acceptance response.
      generation++;
      inflight = null;
      const status = consentStatus(answer);
      set({
        status,
        pending: answer.pending ?? [],
        notices: answer.notices ?? [],
      });
      return status === "clear";
    } catch (error) {
      if (!current()) return false;
      if (isLegalVersionChanged(error)) {
        // Fetch the new text and ask again; never agree on the client's behalf.
        set({ error: LEGAL_VERSION_CHANGED });
        await get().load(userId);
        return false;
      }
      set({
        error:
          "Your agreement did not reach GRIDGO. Check this phone's connection and try again.",
      });
      return false;
    } finally {
      if (current()) set({ accepting: false });
    }
  },

  reset: () => {
    ownerGeneration++;
    generation++;
    inflight = null;
    set(initial);
  },
}));

/** The gate as the landing ladder reads it: only this account's answer counts. */
export function legalGateFor(
  state: Pick<LegalConsentState, "userId" | "status">,
  userId: string | null | undefined,
): LegalGateStatus {
  if (!userId || state.userId !== userId) return "unknown";
  return state.status;
}
