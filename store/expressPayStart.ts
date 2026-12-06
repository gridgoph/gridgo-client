import { create } from "zustand";

import * as api from "@/lib/api";
import { heldAmountMinor, payStartFailure } from "@/lib/expressPayStart";

/**
 * One `pay/start` per order (gridgo-api#570), however many Pay panels mount,
 * re-mount or are tapped twice. Kept in a store rather than component state:
 * the answer outlives the panel that asked for it, and re-entering Pay must
 * not ask again.
 */
export type PayHold =
  | { phase: "starting" }
  /** GRIDGO holds `amountMinor`. `seen` is false while it differs from what the screen showed before. */
  | { phase: "held"; amountMinor: number; seen: boolean }
  | { phase: "legacy" }
  | { phase: "refused"; line: string }
  | { phase: "failed" };

type State = {
  holds: Record<string, PayHold>;
  /** Cash refused as `express_price_changed`: the amount the client had confirmed. */
  moved: Record<string, number>;
  /**
   * Starts paying on this order, once. Resolves with GRIDGO's answer to adopt,
   * or null when nothing was asked (already held, already asking) or it failed.
   */
  start: (order: api.Order) => Promise<api.ExpressActionResult | null>;
  /** The client saw the changed amount and continues with it. */
  see: (orderId: string) => void;
  /** Forget a refusal or failure so the next attempt asks again. */
  clear: (orderId: string) => void;
  markMoved: (orderId: string, amountMinor: number) => void;
  clearMoved: (orderId: string) => void;
  reset: () => void;
};

export const useExpressPayStart = create<State>((set, get) => {
  const put = (orderId: string, hold: PayHold) => set({ holds: { ...get().holds, [orderId]: hold } });
  return {
    holds: {},
    moved: {},
    start: async (order) => {
      const current = get().holds[order.id];
      if (current && current.phase !== "refused" && current.phase !== "failed") return null;
      const held = heldAmountMinor(order);
      if (held != null) {
        put(order.id, { phase: "held", amountMinor: held, seen: true });
        return null;
      }
      // What the screen showed until now: GRIDGO's own figure for this payment.
      const shown = order.expressOrder?.payment?.options?.amountMinor ?? null;
      put(order.id, { phase: "starting" });
      try {
        const result = await api.startExpressPayment(order.id);
        const amount = result.paymentStart?.amountMinor;
        if (typeof amount !== "number" || !Number.isSafeInteger(amount)) {
          put(order.id, { phase: "failed" });
          return null;
        }
        put(order.id, { phase: "held", amountMinor: amount, seen: shown === amount });
        return result;
      } catch (error) {
        const failure = payStartFailure(error);
        put(order.id, failure.kind === "refused" ? { phase: "refused", line: failure.line } : { phase: failure.kind });
        return null;
      }
    },
    see: (orderId) => {
      const hold = get().holds[orderId];
      if (hold?.phase === "held") put(orderId, { ...hold, seen: true });
    },
    clear: (orderId) => {
      const holds = { ...get().holds };
      delete holds[orderId];
      set({ holds });
    },
    markMoved: (orderId, amountMinor) => set({ moved: { ...get().moved, [orderId]: amountMinor } }),
    clearMoved: (orderId) => {
      const moved = { ...get().moved };
      delete moved[orderId];
      set({ moved });
    },
    reset: () => set({ holds: {}, moved: {} }),
  };
});
