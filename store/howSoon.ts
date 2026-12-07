import { create } from "zustand";

import type { HowSoonAnswer, PrintTarget } from "@/lib/howSoon";

/**
 * This order's answer to "How soon do you need it?" (`lib/howSoon.ts`).
 *
 * Not persisted: it belongs to the errand, like the date beside it. Opening
 * the question from an entry point starts it empty; going back to it from
 * Express or the date keeps the answer drawn. `prepared` is a regular job an
 * entry point has already set up (a Reorder carries its past answers), so
 * "Plan it for later" continues it instead of starting a fresh one.
 */
type HowSoonState = {
  answer: HowSoonAnswer | null;
  prepared: PrintTarget | null;
  open: (prepared?: PrintTarget | null) => void;
  choose: (answer: HowSoonAnswer) => void;
};

export const useHowSoon = create<HowSoonState>((set) => ({
  answer: null,
  prepared: null,
  open: (prepared = null) => set({ answer: null, prepared }),
  choose: (answer) => set({ answer }),
}));
