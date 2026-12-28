import { create } from "zustand";

import { OCR_IDLE, type ReceiptOcrState } from "@/lib/receiptOcr";
import { useBasketQr } from "@/store/basketQr";

export type PaymentProofState = {
  phase: "empty" | "sending" | "stored" | "failed";
  fileName: string;
  fileId: string | null;
  localUri: string | null;
  progress: number | null;
  error: string | null;
};

export const EMPTY_PROOF: PaymentProofState = {
  phase: "empty",
  fileName: "",
  fileId: null,
  localUri: null,
  progress: null,
  error: null,
};

type CheckoutPaymentState = {
  method: "qr_manual" | "cash";
  chooseMethod: (method: "qr_manual" | "cash") => void;
  cartId: string | null;
  generation: number;
  autofilledReference: string | null;
  /** `askedMinor`: what was asked for when the picker opened (`askedAmount`); now, when left out. */
  beginProof: (askedMinor?: number | null) => number;
  applyOcrReference: (reference: string) => void;
  proof: PaymentProofState;
  ocr: ReceiptOcrState;
  reference: string;
  bind: (cartId: string | null) => void;
  setProof: (
    next: PaymentProofState | ((prev: PaymentProofState) => PaymentProofState),
  ) => void;
  setOcr: (next: ReceiptOcrState) => void;
  setReference: (next: string) => void;
  /** What was due when each receipt was added, by file: the first amount stays (`useReceiptAmount`). */
  receiptAmounts: Record<string, number>;
  noteReceiptAmount: (fileId: string, amountMinor: number) => void;
  /** What is due now; what the QR asked for when it was opened; and which of them the picked screenshot was for. */
  dueMinor: number | null;
  qrMinor: number | null;
  qrOpen: boolean;
  pickedForMinor: number | null;
  noteDue: (dueMinor: number | null, qrOpen: boolean) => void;
  /** What the QR asked for when it was last opened: `qrMinor`, or for a basket its own saved amount. */
  qrAmount: () => number | null;
  reset: () => void;
  /** Drafts set aside by `bind` when the store keeps one per key. */
  kept: Record<string, DraftSnapshot>;
  /** Clears one key's draft, whether it is bound now or set aside. */
  forget: (cartId: string) => void;
  /** Clears every draft, bound or set aside (an account change). */
  clearAll: () => void;
  /** Whether this store keeps one draft per key (Express receipts). */
  keepsPerKey: boolean;
};

type DraftSnapshot = Pick<CheckoutPaymentState, "proof" | "ocr" | "reference" | "autofilledReference">;

const NO_AMOUNTS = { dueMinor: null, qrMinor: null, qrOpen: false, pickedForMinor: null };

/** What the client was asked to pay: the amount on the QR when it was last opened, else what is due. */
export const askedAmount = (state: { qrAmount: () => number | null; dueMinor: number | null }) => state.qrAmount() ?? state.dueMinor;

type Paying = { method: unknown; reference: string; proof: { fileId?: string | null } };
/** Whether the client still pays as they did at the tap: same way, same receipt, same reference. */
export const samePayment = (now: Paying, tapped: Paying) =>
  now.method === tapped.method && now.reference === tapped.reference && (now.proof.fileId ?? null) === (tapped.proof.fileId ?? null);

/** Said when the client changed something while the order was being prepared. */
export const CHANGED_WHILE_SENDING = "Your order changed while it was being sent. Check it, then place it again.";

const EMPTY_DRAFT: DraftSnapshot = { proof: EMPTY_PROOF, ocr: OCR_IDLE, reference: "", autofilledReference: null };

/** What a draft keeps while another key is bound: a stored receipt and its reference, never an upload mid-flight. */
function snapshot(state: DraftSnapshot): DraftSnapshot | null {
  const stored = state.proof.phase === "stored" && Boolean(state.proof.fileId);
  if (!stored && !state.reference.trim()) return null;
  return {
    proof: stored ? state.proof : EMPTY_PROOF,
    ocr: stored ? state.ocr : OCR_IDLE,
    reference: state.reference,
    autofilledReference: state.autofilledReference,
  };
}

/**
 * Checkout's receipt and reference, kept outside the screen.
 *
 * Address navigation must not discard a receipt already uploaded. Draft
 * lifetime and replacement rules: `docs/RECEIPT_OCR_VALIDATION.md#draft-ownership`.
 */
export const createPaymentDraft = (options: { keepPerKey?: boolean; basket?: boolean } = {}) => create<CheckoutPaymentState>((set, get) => ({
  method: "qr_manual",
  chooseMethod: (method) => set({ method }),
  cartId: null,
  generation: 0,
  autofilledReference: null,
  proof: EMPTY_PROOF,
  ocr: OCR_IDLE,
  reference: "",
  kept: {},
  keepsPerKey: Boolean(options.keepPerKey),

  bind: (cartId) => {
    const state = get();
    if (state.cartId === cartId) return;
    // Express receipts keep one draft per account and order: binding another sets this one aside.
    const kept = { ...state.kept };
    if (options.keepPerKey && state.cartId) {
      const current = snapshot(state);
      if (current) kept[state.cartId] = current;
    }
    const restored = (options.keepPerKey && cartId ? kept[cartId] : null) ?? EMPTY_DRAFT;
    if (cartId) delete kept[cartId];
    set({
      cartId,
      method: "qr_manual",
      generation: state.generation + 1,
      ...NO_AMOUNTS,
      ...restored,
      kept,
    });
  },

  forget: (cartId) => {
    if (get().cartId === cartId) {
      set({ generation: get().generation + 1, ...EMPTY_DRAFT });
      return;
    }
    const kept = { ...get().kept };
    delete kept[cartId];
    set({ kept });
  },

  clearAll: () =>
    set({ cartId: null, method: "qr_manual", generation: get().generation + 1, ...EMPTY_DRAFT, kept: {} }),

  beginProof: (askedMinor) => {
    const state = get();
    const generation = state.generation + 1;
    set({
      generation,
      proof: EMPTY_PROOF,
      ocr: OCR_IDLE,
      reference: state.reference === state.autofilledReference ? "" : state.reference,
      autofilledReference: null,
      pickedForMinor: askedMinor === undefined ? askedAmount(state) : askedMinor,
    });
    return generation;
  },

  applyOcrReference: (reference) => {
    const state = get();
    if (state.reference.trim() && state.reference !== state.autofilledReference) return;
    set({ reference, autofilledReference: reference });
  },

  setProof: (next) =>
    set((state) => ({
      proof: typeof next === "function" ? next(state.proof) : next,
    })),

  setOcr: (ocr) => set({ ocr }),

  setReference: (reference) => set({ reference }),

  receiptAmounts: {},
  noteReceiptAmount: (fileId, amountMinor) => {
    const { receiptAmounts, pickedForMinor } = get();
    if (receiptAmounts[fileId] == null) set({ receiptAmounts: { ...receiptAmounts, [fileId]: pickedForMinor ?? amountMinor } });
  },
  ...NO_AMOUNTS,
  noteDue: (dueMinor, qrOpen) => {
    const state = get();
    // The first amount this opening showed: the client may have paid it before it moved.
    const opened = qrOpen && dueMinor != null && (!state.qrOpen || state.qrAmount() == null);
    const saves = Boolean(options.basket && state.cartId);
    if (opened && saves) useBasketQr.getState().record(state.cartId as string, dueMinor);
    set({ dueMinor, qrOpen, ...(opened && !saves ? { qrMinor: dueMinor } : {}) });
  },
  qrAmount: () => (options.basket && get().cartId ? useBasketQr.getState().shown(get().cartId) : get().qrMinor),

  reset: () => {
    if (options.basket) useBasketQr.getState().forget();
    set({
      cartId: null,
      method: "qr_manual",
      generation: get().generation + 1,
      autofilledReference: null,
      proof: EMPTY_PROOF,
      ocr: OCR_IDLE,
      reference: "",
      receiptAmounts: {},
      ...NO_AMOUNTS,
    });
  },
}));

/** Checkout and order payments never replace each other's in-memory draft. */
export const useCheckoutPayment = createPaymentDraft({ basket: true });
export const useOrderPayment = createPaymentDraft();
/** A higher-fee delivery pin's one surcharge transfer. */
export const usePinPayment = createPaymentDraft();
/** Cash no-show debt proof has its own owner and upload purpose. */
export const useCashPayment = createPaymentDraft();
/** An approved order change's QR top-up (report F9FCD485). */
export const useChangePayment = createPaymentDraft();

export type PaymentDraftStore = typeof useCheckoutPayment;
/** Express Pay's receipt; bound once, so a recreated draft keeps the screenshot. */
export const useExpressPayment = createPaymentDraft();

/** One key's draft, whether it is bound now or set aside: a form reads its own, never whichever is bound. */
export function draftOf<K extends keyof DraftSnapshot>(
  state: Pick<CheckoutPaymentState, "cartId" | "kept"> & DraftSnapshot,
  key: string | null,
  field: K,
): DraftSnapshot[K] {
  if (state.cartId === key) return state[field];
  return ((key ? state.kept[key] : null) ?? EMPTY_DRAFT)[field];
}
