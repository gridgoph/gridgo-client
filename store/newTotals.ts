import { create } from "zustand";

/**
 * Baskets whose total moved at Place order, until the client agrees to the new
 * one. Kept outside the screen and by basket, so neither leaving the step nor a
 * second change drops the question.
 */
export const useNewTotals = create<{
  asked: Record<string, true>;
  ask: (cartId: string) => void;
  agree: (cartId: string) => void;
  reset: () => void;
}>((set) => ({
  asked: {},
  ask: (cartId) => set((state) => ({ asked: { ...state.asked, [cartId]: true } })),
  agree: (cartId) =>
    set((state) => {
      const asked = { ...state.asked };
      delete asked[cartId];
      return { asked };
    }),
  reset: () => set({ asked: {} }),
}));
