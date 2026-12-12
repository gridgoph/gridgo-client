import { create } from "zustand";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { profileLinksStale, type ShopProfile } from "@/lib/shopProfileRead";

/**
 * Shop profiles read on this visit to the Express map (gridgo-client#560).
 * One `GET /shops/:supplierId/profile` per shop, shared by the sheet, the
 * profile and its three tabs; read again only after a failure's Try again or
 * once GRIDGO's signed photo links are about to lapse. Kept in memory only and
 * dropped when the map closes: nothing about a shop or its reviewers is kept
 * beyond the visit (plan section 6).
 */
export type ShopProfileEntry = {
  /** `missing`: GRIDGO has no profile to show (switch off, older API, 404 or 403). */
  status: "loading" | "ready" | "missing" | "error";
  profile: ShopProfile | null;
  error: string | null;
};

export const PROFILE_LOAD_ERROR = "Shop details didn't load. Check your connection and try again.";

type ShopProfilesState = {
  entries: Record<string, ShopProfileEntry>;
  /** Bumped by `reset`, so an answer for an earlier visit is dropped. */
  generation: number;
  load: (supplierId: string, options?: { retry?: boolean }) => Promise<void>;
  reset: () => void;
};

export const useShopProfiles = create<ShopProfilesState>((set, get) => ({
  entries: {},
  generation: 0,
  load: async (supplierId, { retry = false } = {}) => {
    const current = get().entries[supplierId];
    if (current?.status === "loading" || current?.status === "missing") return;
    if (current?.status === "error" && !retry) return;
    if (current?.status === "ready" && current.profile && !profileLinksStale(current.profile)) return;
    const generation = get().generation;
    const put = (entry: ShopProfileEntry) => {
      if (get().generation !== generation) return;
      set((state) => ({ entries: { ...state.entries, [supplierId]: entry } }));
    };
    // A stale read keeps drawing what it had while it is read again.
    put({ status: "loading", profile: current?.profile ?? null, error: null });
    try {
      const profile = await api.getShopProfile(supplierId);
      put(profile ? { status: "ready", profile, error: null } : { status: "missing", profile: null, error: null });
    } catch (failure) {
      put({ status: "error", profile: null, error: userFacingError(failure, PROFILE_LOAD_ERROR) });
    }
  },
  reset: () => set((state) => ({ entries: {}, generation: state.generation + 1 })),
}));
