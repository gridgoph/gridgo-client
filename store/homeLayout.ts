import { create } from "zustand";
import { persist } from "zustand/middleware";

import { createPersistStorage } from "@/lib/persistStorage";

type HomeLayoutStore = {
  /**
   * How tall Home's notice slot was when it last settled, for the account
   * that saw it (0 when it held nothing). Null until it has settled once.
   */
  notice: { owner: string; height: number } | null;
  /** How many featured prints the last read returned. Null until one lands. */
  featuredCount: number | null;
  noteNotice: (owner: string, height: number) => void;
  noteFeatured: (count: number) => void;
};

/**
 * What Home looked like the last time its reads settled, so the next Home
 * holds the same room while they are out and nothing below it jumps when
 * they land (review of UX finding C-01). Layout only: no order, price or
 * notice content is kept.
 */
export const useHomeLayout = create<HomeLayoutStore>()(
  persist(
    (set, get) => ({
      notice: null,
      featuredCount: null,
      noteNotice: (owner, height) => {
        const held = get().notice;
        const rounded = Math.round(height);
        if (held?.owner === owner && held.height === rounded) return;
        set({ notice: { owner, height: rounded } });
      },
      noteFeatured: (count) => {
        if (get().featuredCount !== count) set({ featuredCount: count });
      },
    }),
    {
      name: "gridgo.client.homeLayout.v1",
      storage: createPersistStorage(),
      partialize: (state) => ({ notice: state.notice, featuredCount: state.featuredCount }),
    },
  ),
);

/** The room Home holds for its notice while the orders read is out. */
export function pendingNoticeHeight(
  held: HomeLayoutStore["notice"],
  userId: string | null,
  fallbackShowing: boolean,
): number {
  if (held && userId && held.owner === userId) return held.height;
  // Never settled for this account: a card is coming if anything local is.
  return fallbackShowing ? NOTICE_PENDING_HEIGHT : 0;
}

/** A one-card notice (the legal notice, a season banner) at 390 px. */
export const NOTICE_PENDING_HEIGHT = 116;
