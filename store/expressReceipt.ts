import { create } from "zustand";

import { createPaymentDraft } from "@/store/checkoutPayment";

/**
 * Express receipts (gridgo-api#573 review). The draft is kept per account and
 * order, so opening another order's receipt and coming back keeps a chosen
 * screenshot, and a success clears only its own.
 */
export const useAcceptFirstPayment = createPaymentDraft({ keepPerKey: true });

/** The draft's key: one per account and order. */
export function receiptDraftKey(userId: string | null | undefined, orderId: string): string {
  return `${userId ?? "signed-out"}:${orderId}`;
}

/** A send's key: the account, the order and the rejection it answers (a first payment has none). */
export function receiptAttemptKey(userId: string | null | undefined, orderId: string, rejectedAt: string | null | undefined): string {
  return `${receiptDraftKey(userId, orderId)}:${rejectedAt ?? "first"}`;
}

type Attempt =
  | { phase: "sending" }
  /** The answer never came: blocked until the order is read again (a different order object). */
  | { phase: "uncertain"; order: object };

type ReceiptSendsState = {
  attempts: Record<string, Attempt>;
  /** Claims the key for one send; false while another form is sending it or its last answer is unknown. */
  begin: (key: string, order: object) => boolean;
  finish: (key: string) => void;
  uncertain: (key: string, order: object) => void;
  reset: () => void;
};

/**
 * One receipt in flight per attempt, whichever form sends it: a second mounted
 * form, or a retry after a timeout, cannot post the same receipt again before
 * the order is read (the server does not deduplicate across rejections).
 */
export const useReceiptSends = create<ReceiptSendsState>((set, get) => ({
  attempts: {},
  begin: (key, order) => {
    if (blocked(get().attempts[key], order)) return false;
    set({ attempts: { ...get().attempts, [key]: { phase: "sending" } } });
    return true;
  },
  finish: (key) => {
    const attempts = { ...get().attempts };
    delete attempts[key];
    set({ attempts });
  },
  uncertain: (key, order) => set({ attempts: { ...get().attempts, [key]: { phase: "uncertain", order } } }),
  reset: () => set({ attempts: {} }),
}));

/** Whether a send on this key must wait: one is in flight, or its answer is unknown and the order not read since. */
export function blocked(attempt: Attempt | undefined, order: object): boolean {
  if (!attempt) return false;
  return attempt.phase === "sending" || attempt.order === order;
}

/** An account change forgets every receipt draft and send. */
export function clearExpressReceipts(): void {
  useAcceptFirstPayment.getState().clearAll();
  useReceiptSends.getState().reset();
}
