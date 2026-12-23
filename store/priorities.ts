import { create } from "zustand";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { clearMatchPrefetch } from "@/lib/matchPrefetch";
import { completeRanking, isCompleteRanking, type PriorityRanking } from "@/lib/priorities";

/**
 * How this client wants GRIDGO to match.
 *
 * The ranking belongs to the account, not the phone: `GET /me/preferences`
 * answers with the saved order and a `version`, and matching reads the same
 * record server-side. So there is nothing persisted here — a second device
 * signs in and already knows, and this store is only the copy the screens
 * read while the app is open.
 *
 * `version: 0` is the platform default coming back because nobody has answered
 * yet. That is not a preference, so the app treats it as unranked and asks;
 * matching on a default and calling it the client's choice would be the one
 * thing this whole flow is built to avoid.
 *
 * `loaded` matters more than usual: the landing ladder reads it, and acting
 * before the account has answered would send a client who ranked last week
 * back to the ranking screen.
 */
export type PrioritiesState = {
  ranking: PriorityRanking | null;
  /** Suppress automatic tutorials for the session that created the first ranking. */
  firstRankingSaved: boolean;
  /** True once GRIDGO has answered, whether or not a ranking came back. */
  loaded: boolean;
  loading: boolean;
  error: string | null;
  /** A save is with GRIDGO. Lives here, not in the screen, so it outlives it. */
  saving: boolean;
  /** Why the last save did not land, in words. Null once one does. */
  saveError: string | null;
  load: () => Promise<void>;
  /**
   * Resolves true once GRIDGO has kept the order, false when it has not — the
   * reason is on `saveError`. Never throws, so a screen cannot leave its
   * button reading "Saving…" because a rejection went unhandled.
   */
  save: (ranking: PriorityRanking) => Promise<boolean>;
  clearSaveError: () => void;
  /** Sign-out: forget this account's answer without asking the next one. */
  reset: () => void;
};

let loadGeneration = 0;
let pendingRead: Promise<void> | null = null;

export const usePriorities = create<PrioritiesState>()((set, get) => ({
  ranking: null,
  firstRankingSaved: false,
  loaded: false,
  loading: false,
  error: null,
  saving: false,
  saveError: null,

  load: () => {
    if (pendingRead) return pendingRead;
    const generation = loadGeneration;
    set({ loading: true });
    pendingRead = (async () => {
      try {
        const preferences = await api.getPreferences();
        if (generation !== loadGeneration) return;
        set({
          // An unanswered account carries the default ranking and version 0.
          // An order saved before cost existed is a real choice, kept and
          // completed rather than thrown away -- being sent back to redo a screen
          // you already finished is the worst possible answer to a new factor.
          ranking: preferences.version > 0 ? completeRanking(preferences.ranking) : null,
          loaded: true,
          error: null,
        });
      } catch (error) {
        if (generation !== loadGeneration) return;
        // A failed read still counts as loaded, and deliberately so: the landing
        // ladder draws nothing while this is outstanding, so leaving it false
        // would hold a client on a blank screen until they killed the app. The
        // ranking screen is the safe place to land instead — it is where they
        // were going on a first run anyway, and it says so plainly if saving
        // fails too.
        set({
          loaded: true,
          error: userFacingError(error, "GRIDGO could not read your matching preference."),
        });
      } finally {
        if (generation === loadGeneration) {
          pendingRead = null;
          set({ loading: false });
        }
      }
    })();
    return pendingRead;
  },

  save: async (ranking) => {
    if (get().saving) return false;
    const generation = loadGeneration;
    set({ saving: true, saveError: null });
    try {
      const saved = await api.savePreferences([...ranking]);
      if (generation !== loadGeneration) return false;
      // A match started under the old order would be served to the next
      // screen that asks, and it would be the old order's shop.
      clearMatchPrefetch();
      // This write is newer than any read still pending for this account.
      // Its response must stay authoritative if that read resolves last.
      loadGeneration++;
      pendingRead = null;
      set({
        loading: false,
        ranking: completeRanking(saved.ranking) ?? ranking,
        firstRankingSaved: get().firstRankingSaved || saved.version === 1,
        loaded: true,
        error: null,
        saving: false,
      });
      return true;
    } catch (error) {
      if (generation !== loadGeneration) return false;
      set({
        saving: false,
        saveError: userFacingError(
          error,
          "GRIDGO could not save your order. Check your connection and try again.",
        ),
      });
      return false;
    }
  },

  clearSaveError: () => set({ saveError: null }),

  reset: () => {
    loadGeneration++;
    pendingRead = null;
    set({
      ranking: null,
      firstRankingSaved: false,
      loaded: false,
      loading: false,
      error: null,
      saving: false,
      saveError: null,
    });
  },
}));

/** True once the client has actually put every factor in order. */
export function hasRanked(state: Pick<PrioritiesState, "ranking">): boolean {
  return isCompleteRanking(state.ranking);
}
