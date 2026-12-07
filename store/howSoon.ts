import { create } from "zustand";

import type { HowSoonAnswer, PrintTarget } from "@/lib/howSoon";

/**
 * This order's answer to "How soon do you need it?" (`lib/howSoon.ts`).
 *
 * Not persisted: it belongs to the errand, like the date beside it. Opening
 * the question from an entry point starts it empty; going back to it from
 * Express or the date keeps the answer drawn. `prepared` is the regular job
 * this question already started (or a Reorder set up before asking), so
 * tapping "Plan it for later" again continues it instead of starting afresh.
 * `onStack` counts mounted question screens, so "Order the regular way" can
 * take the question off the stack with Express.
 */
type HowSoonState = {
  answer: HowSoonAnswer | null;
  prepared: PrintTarget | null;
  onStack: number;
  open: (prepared?: PrintTarget | null) => void;
  choose: (answer: HowSoonAnswer) => void;
  prepare: (target: PrintTarget) => void;
  mounted: (delta: 1 | -1) => void;
};

export const useHowSoon = create<HowSoonState>((set) => ({
  answer: null,
  prepared: null,
  onStack: 0,
  open: (prepared = null) => set({ answer: null, prepared }),
  choose: (answer) => set({ answer }),
  prepare: (target) => set({ prepared: target }),
  mounted: (delta) => set((state) => ({ onStack: Math.max(0, state.onStack + delta) })),
}));
