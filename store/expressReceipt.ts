import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";

import { createPersistStorage } from "@/lib/persistStorage";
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

/** The receipt a draft holds, and the amount on screen when it was added. */
export type ProofAmount = { fileId: string; amountMinor: number };

type QrShownState = {
  /** By payment attempt (`receiptAttemptKey`): the amount a QR was on screen with. */
  shown: Record<string, number>;
  /** By receipt draft (`receiptDraftKey`): the proof it holds and the amount it was added at. */
  proofs: Record<string, ProofAmount>;
  /** By attempt: "Pay cash instead", for the cash confirmation in progress only. Never saved. */
  cashChosen: Record<string, boolean>;
  /** The saved record is back from the phone's storage: no payment method is offered before. */
  hydrated: boolean;
  /** Reading it failed. That is not an empty record: nothing is offered or saved until a read works. */
  readFailed: boolean;
  /** Try again: read the phone's copy once more. */
  reread: () => void;
  keyFor: typeof receiptAttemptKey;
  record: (attemptKey: string, amountMinor: number) => void;
  recordProof: (draftKey: string, fileId: string, amountMinor: number) => void;
  chooseCash: (attemptKey: string) => void;
  /** The cash answer no longer applies: a QR was shown again, or the cash confirmation was left. */
  dropCash: (attemptKey: string) => void;
  /** The attempt is over (sent, paid in cash) or replaced: its amounts go. */
  settle: (attemptKey: string, draftKey?: string) => void;
  forgetProof: (draftKey: string) => void;
  /**
   * The signed-in account changed: keep only that account's amounts, or none
   * on a real sign-out (`null`). The same account signing in again, as every
   * launch does, keeps everything. Before the record is back from storage
   * this is remembered and applied once it is.
   */
  forAccount: (userId: string | null) => void;
};

/** An account change seen before the record was back from storage. */
let pendingAccount: string | null | undefined;
function readyToSave(): boolean {
  return useQrShown.getState().hydrated;
}

/**
 * The phone's copy is written only once it has been read: a write before that
 * (an empty record, a cash answer) would land over what the last launch saved.
 */
type SavedQrRecord = Pick<QrShownState, "shown" | "proofs">;
const savedUntilHydrated = ((): PersistStorage<SavedQrRecord> | undefined => {
  const storage = createPersistStorage<SavedQrRecord>();
  return storage && {
    ...storage,
    setItem: (name: string, value: StorageValue<SavedQrRecord>): unknown =>
      readyToSave() ? storage.setItem(name, value) : undefined,
  };
})();

const without = <T,>(record: Record<string, T>, key: string | undefined) => {
  if (!key || !(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
};

/**
 * What the client was shown to pay (review of #558). Saved on the phone, as
 * the picker's resume record is, so it outlasts a visit to Pay and the app
 * being killed: a receipt added for ₱43.50 is never sent as ₱29.00, and cash
 * after a QR always asks about a transfer already made. Kept whether or not
 * GRIDGO held the price (`pay/start`).
 */
export const useQrShown = create<QrShownState>()(
  persist(
    (set, get) => ({
      shown: {},
      proofs: {},
      cashChosen: {},
      hydrated: false,
      readFailed: false,
      reread: () => {
        if (get().hydrated) return;
        set({ readFailed: false });
        void useQrShown.persist.rehydrate();
      },
      keyFor: receiptAttemptKey,
      record: (attemptKey, amountMinor) => set({ shown: { ...get().shown, [attemptKey]: amountMinor } }),
      recordProof: (draftKey, fileId, amountMinor) => set({ proofs: { ...get().proofs, [draftKey]: { fileId, amountMinor } } }),
      chooseCash: (attemptKey) => set({ cashChosen: { ...get().cashChosen, [attemptKey]: true } }),
      dropCash: (attemptKey) => {
        if (get().cashChosen[attemptKey]) set({ cashChosen: without(get().cashChosen, attemptKey) });
      },
      settle: (attemptKey, draftKey) =>
        set({ shown: without(get().shown, attemptKey), cashChosen: without(get().cashChosen, attemptKey), proofs: without(get().proofs, draftKey) }),
      forgetProof: (draftKey) => set({ proofs: without(get().proofs, draftKey) }),
      forAccount: (userId) => {
        if (!get().hydrated) {
          pendingAccount = userId;
          return;
        }
        const mine = <T,>(record: Record<string, T>) =>
          Object.fromEntries(Object.entries(record).filter(([key]) => userId != null && key.startsWith(`${userId}:`)));
        const shown = mine(get().shown);
        const proofs = mine(get().proofs);
        if (Object.keys(shown).length === Object.keys(get().shown).length && Object.keys(proofs).length === Object.keys(get().proofs).length) return;
        set({ shown, proofs });
      },
    }),
    {
      name: "gridgo-express-qr-shown",
      storage: savedUntilHydrated,
      partialize: (state) => ({ shown: state.shown, proofs: state.proofs }),
      onRehydrateStorage: () => (_state, error) => {
        // A failed read leaves the store unloaded, so the guarded storage writes nothing over the
        // copy still on the phone, and Pay waits on Try again.
        if (error) {
          useQrShown.setState({ readFailed: true });
          return;
        }
        useQrShown.setState({ hydrated: true, readFailed: false });
        if (pendingAccount === undefined) return;
        const account = pendingAccount;
        pendingAccount = undefined;
        useQrShown.getState().forAccount(account);
      },
    },
  ),
);

/** The proof's own amount, only for the receipt the draft holds now. */
export function proofAmountFor(proofs: Record<string, ProofAmount>, draftKey: string, fileId: string | null): number | null {
  const row = proofs[draftKey];
  return row && fileId && row.fileId === fileId ? row.amountMinor : null;
}

/** An account change forgets every receipt draft and send. */
export function clearExpressReceipts(): void {
  useAcceptFirstPayment.getState().clearAll();
  useReceiptSends.getState().reset();
  // The amounts a client was shown are the account's, not this session's: `forAccount` owns them.
  useQrShown.setState({ cashChosen: {} });
}
