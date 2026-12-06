import { create } from "zustand";

import * as api from "@/lib/api";
import { heldAmountMinor, payStartFailure, startedAmountMinor } from "@/lib/expressPayStart";

/**
 * Starting an Express payment (gridgo-api#570), per order. Kept in a store
 * rather than component state: the answer outlives the panel that asked, and
 * re-entering Pay must not ask again.
 *
 * The amount shown with a QR is fixed for that QR. `shownMinor` records it the
 * moment the QR becomes visible; every receipt for that transfer sends it as
 * `expectedAmountMinor`, and a later different amount hides the QR until the
 * client has been told.
 */
export type PayEntry = {
  phase: "starting" | "held" | "legacy" | "refused" | "failed";
  /** The amount the client saw before this QR: at the entry tap, else when Pay opened. */
  baselineMinor: number | null;
  /** The amount to pay: GRIDGO's hold, or on an older GRIDGO the amount the order showed. */
  payMinor: number | null;
  /** False while `payMinor` differs from what the client last saw. */
  accepted: boolean;
  /** The amount a QR was shown with; null until a QR is on screen. */
  shownMinor: number | null;
  line: string | null;
};

type State = {
  entries: Record<string, PayEntry>;
  /** The amount on screen when the client tapped into QR (cash panel, home printer). */
  entered: Record<string, number>;
  /** Cash refused as `express_price_changed`: the amount the client had confirmed. */
  moved: Record<string, number>;
  /** Cash chosen after a QR was on screen: the question about a transfer already made is open. */
  asking: Record<string, boolean>;
  ask: (orderId: string, open: boolean) => void;
  /** Remember what the client saw as they tapped into QR. */
  prepare: (orderId: string, amountMinor: number | null | undefined) => void;
  /**
   * Starts paying on this order, once. Resolves with GRIDGO's answer to adopt,
   * or null when nothing was asked (already held, already asking) or it failed.
   */
  start: (order: api.Order) => Promise<api.ExpressActionResult | null>;
  /** The client continues with the amount now due; any earlier QR is gone. */
  accept: (orderId: string, payMinor?: number) => void;
  /** A QR is on screen for this amount. */
  shown: (orderId: string, amountMinor: number) => void;
  /** Pay closed: an older-GRIDGO answer, a refusal or a failure is not kept past this visit. */
  leave: (orderId: string) => void;
  /** Forget a refusal or failure so the next attempt asks again. */
  clear: (orderId: string) => void;
  markMoved: (orderId: string, amountMinor: number) => void;
  clearMoved: (orderId: string) => void;
  reset: () => void;
};

const omit = <T,>(record: Record<string, T>, key: string) => {
  const next = { ...record };
  delete next[key];
  return next;
};

export const useExpressPayStart = create<State>((set, get) => {
  const put = (orderId: string, entry: PayEntry) => set({ entries: { ...get().entries, [orderId]: entry } });
  return {
    entries: {},
    entered: {},
    moved: {},
    asking: {},
    ask: (orderId, open) => set({ asking: open ? { ...get().asking, [orderId]: true } : omit(get().asking, orderId) }),
    prepare: (orderId, amountMinor) => {
      if (typeof amountMinor === "number") set({ entered: { ...get().entered, [orderId]: amountMinor } });
    },
    start: async (order) => {
      const current = get().entries[order.id];
      if (current?.phase === "starting" || current?.phase === "held") return null;
      // What the client saw: a QR already on screen, else the entry tap, else Pay as it opened.
      const baseline = current?.shownMinor ?? get().entered[order.id] ?? order.expressOrder?.payment?.options?.amountMinor ?? null;
      set({ entered: omit(get().entered, order.id) });
      const base = { baselineMinor: baseline, shownMinor: current?.shownMinor ?? null, line: null };
      const held = heldAmountMinor(order);
      if (held != null) {
        put(order.id, { ...base, phase: "held", payMinor: held, accepted: held === baseline });
        return null;
      }
      put(order.id, { ...base, phase: "starting", payMinor: null, accepted: false });
      try {
        const result = await api.startExpressPayment(order.id);
        const amount = startedAmountMinor(result, order.id);
        if (get().entries[order.id]?.phase !== "starting") return null;
        if (amount == null) {
          put(order.id, { ...base, phase: "failed", payMinor: null, accepted: false });
          return null;
        }
        put(order.id, { ...base, phase: "held", payMinor: amount, accepted: amount === baseline });
        return result;
      } catch (error) {
        if (get().entries[order.id]?.phase !== "starting") return null;
        const answer = payStartFailure(error);
        // Asked again because a read showed a price history or a hold: "no such route" is no longer believable.
        const failure = answer.kind === "legacy" && current?.phase === "legacy" ? ({ kind: "failed" } as const) : answer;
        put(
          order.id,
          failure.kind === "legacy"
            ? // Only the confirmed older GRIDGO: the amount the client saw, as before.
              { ...base, phase: "legacy", payMinor: baseline, accepted: true }
            : { ...base, phase: failure.kind, payMinor: null, accepted: false, line: failure.kind === "refused" ? failure.line : null },
        );
        return null;
      }
    },
    accept: (orderId, payMinor) => {
      const entry = get().entries[orderId];
      if (!entry) return;
      const amount = payMinor ?? entry.payMinor;
      // A new amount is a new QR: nothing about the earlier one carries over.
      put(orderId, { ...entry, payMinor: amount, baselineMinor: amount, accepted: true, shownMinor: null });
    },
    shown: (orderId, amountMinor) => {
      const entry = get().entries[orderId];
      if (entry && entry.shownMinor == null) put(orderId, { ...entry, shownMinor: amountMinor });
    },
    leave: (orderId) => {
      const entry = get().entries[orderId];
      set({ entered: omit(get().entered, orderId), asking: omit(get().asking, orderId) });
      if (entry && entry.phase !== "starting" && entry.phase !== "held") set({ entries: omit(get().entries, orderId) });
    },
    clear: (orderId) => {
      const entry = get().entries[orderId];
      if (entry?.phase === "starting") return;
      // A QR already shown keeps its amount: the client may have paid it.
      if (entry?.shownMinor != null) put(orderId, { ...entry, phase: "failed", payMinor: null, accepted: false, line: null });
      else set({ entries: omit(get().entries, orderId) });
    },
    markMoved: (orderId, amountMinor) => set({ moved: { ...get().moved, [orderId]: amountMinor } }),
    clearMoved: (orderId) => set({ moved: omit(get().moved, orderId) }),
    reset: () => set({ entries: {}, entered: {}, moved: {}, asking: {} }),
  };
});
