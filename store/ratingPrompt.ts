import { create } from "zustand";
import { persist } from "zustand/middleware";

import { createPersistStorage } from "@/lib/persistStorage";

const STORAGE_KEY = "gridgo.client.ratingPrompt.v1";
/** Enough for months of orders; the oldest fall off first. */
const KEEP = 100;

type RatingPromptStore = {
  hydrated: boolean;
  /** Orders whose rating panel was put away with Not now. Persisted, per phone. */
  skipped: string[];
  skip: (orderId: string) => void;
};

/**
 * The rating panel after pickup (report 18CA1296) pops up once per order.
 * "Not now" leaves the rating card on the order page instead, so reopening
 * the order never asks again.
 */
export const useRatingPrompt = create<RatingPromptStore>()(
  persist(
    (set, get) => ({
      hydrated: false,
      skipped: [],
      skip: (orderId) => {
        if (get().skipped.includes(orderId)) return;
        set({ skipped: [...get().skipped, orderId].slice(-KEEP) });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createPersistStorage(),
      partialize: (state) => ({ skipped: state.skipped }),
      onRehydrateStorage: () => () => {
        useRatingPrompt.setState({ hydrated: true });
      },
    },
  ),
);
