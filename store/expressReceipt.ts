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
  /** The answer never came: blocked until a read of the order started after `since` succeeds. */
  | { phase: "uncertain"; since: number };

/** The newest order reads by token: a token is taken when a read starts. */
type Reads = { ok: number; failed: number };

type ReceiptSendsState = {
  attempts: Record<string, Attempt>;
  reads: Record<string, Reads>;
  /** One counter orders sends' uncertainty and reads' starts. */
  seq: number;
  /** Claims the key for one send; false while another form is sending it or its last answer is unknown. */
  begin: (key: string, orderId: string) => boolean;
  finish: (key: string) => void;
  uncertain: (key: string) => void;
  /** A read of the order starts: its token. */
  readStarted: (orderId: string) => number;
  readSucceeded: (orderId: string, token: number) => void;
  readFailed: (orderId: string, token: number) => void;
  reset: () => void;
};

const NO_READS: Reads = { ok: 0, failed: 0 };

/**
 * One receipt in flight per attempt, whichever form sends it: a second mounted
 * form, or a retry after an unknown answer, cannot post the same receipt again
 * before a read of the order that started after the uncertainty succeeds (the
 * server does not deduplicate across rejections).
 */
export const useReceiptSends = create<ReceiptSendsState>((set, get) => {
  const next = () => {
    const seq = get().seq + 1;
    set({ seq });
    return seq;
  };
  const record = (orderId: string, field: keyof Reads, token: number) => {
    const reads = get().reads[orderId] ?? NO_READS;
    if (reads[field] >= token) return;
    set({ reads: { ...get().reads, [orderId]: { ...reads, [field]: token } } });
  };
  return {
    attempts: {},
    reads: {},
    seq: 0,
    begin: (key, orderId) => {
      if (blocked(get().attempts[key], get().reads[orderId])) return false;
      set({ attempts: { ...get().attempts, [key]: { phase: "sending" } } });
      return true;
    },
    finish: (key) => {
      const attempts = { ...get().attempts };
      delete attempts[key];
      set({ attempts });
    },
    uncertain: (key) => {
      const since = next();
      set({ attempts: { ...get().attempts, [key]: { phase: "uncertain", since } } });
    },
    readStarted: () => next(),
    readSucceeded: (orderId, token) => record(orderId, "ok", token),
    readFailed: (orderId, token) => record(orderId, "failed", token),
    reset: () => set({ attempts: {}, reads: {} }),
  };
});

/** Whether a send must wait: one is in flight, or its answer is unknown and no read since has succeeded. */
export function blocked(attempt: Attempt | undefined, reads: Reads | undefined): boolean {
  if (!attempt) return false;
  return attempt.phase === "sending" || (reads?.ok ?? 0) <= attempt.since;
}

/** The read after an unknown answer failed: the form offers Check again, never Send. */
export function needsCheckAgain(attempt: Attempt | undefined, reads: Reads | undefined): boolean {
  return attempt?.phase === "uncertain" && blocked(attempt, reads) && (reads?.failed ?? 0) > attempt.since;
}

/** An account change forgets every receipt draft and send. */
export function clearExpressReceipts(): void {
  useAcceptFirstPayment.getState().clearAll();
  useReceiptSends.getState().reset();
}
