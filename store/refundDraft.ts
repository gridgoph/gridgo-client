import { create } from "zustand";

import * as api from "@/lib/api";
import type { CancellationQuote, RefundKind, RefundProvider } from "@/lib/api";
import { refundErrorMessage } from "@/lib/copy";
import { failedUpload, retryImage, uploadImage, writeSlot, type ImageUpload, type SlotWrite } from "@/lib/imageUpload";
import { pickImage as pickAnyImage } from "@/lib/pickImage";
import {
  MAX_REFUND_EVIDENCE,
  REFUND_EVIDENCE_MAX_MIB,
  REFUND_QR_MAX_MIB,
  cancellationQuoteRefusal,
  type QuoteRefusal,
} from "@/lib/refunds";

/** One picked image on its way to (or stored on) GRIDGO. */
export type RefundUpload = ImageUpload;

/**
 * The cancellation quote as the screen draws it. Only `ready` carries an
 * amount the client may confirm; `refused` says why there is none.
 */
export type QuoteRead =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; quote: CancellationQuote }
  | { phase: "refused"; refusal: QuoteRefusal }
  | { phase: "failed"; message: string };

type Draft = {
  /** A closed screen may reopen with the very same order ID under a new session. */
  generation: number;
  /** `request:<orderId>` or `account:<refundId>`. A new scope starts empty. */
  scope: string | null;
  kind: RefundKind | null;
  reason: string;
  evidence: RefundUpload[];
  qr: RefundUpload | null;
  provider: RefundProvider | null;
  accountName: string;
  ownershipConfirmed: boolean;
  /**
   * The key for the body as it stands. Any edit clears it, so a retry of the
   * same body replays and a changed body is a new request.
   */
  idempotencyKey: string | null;
  destinationVersion: number | null;
  /** Raised by the tap that sends, lowered in its `finally`. */
  busy: boolean;
  error: string | null;
  quote: QuoteRead;
  /** Said once the amount was checked again after a stale confirmation. */
  quoteNotice: string | null;
};

type Actions = {
  bind: (scope: string) => void;
  reset: () => void;
  setKind: (kind: RefundKind) => void;
  setReason: (reason: string) => void;
  setProvider: (provider: RefundProvider) => void;
  setAccountName: (name: string) => void;
  setOwnershipConfirmed: (confirmed: boolean) => void;
  pickQr: () => Promise<void>;
  addEvidence: () => Promise<void>;
  removeEvidence: (key: string) => void;
  /** Send a failed QR or photo again: same file, no picker. */
  retryQr: () => void;
  retryEvidence: (key: string) => void;
  /** The key to send with the current body, minted on first use. */
  keyForSend: (destinationVersion?: number) => string;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
  /**
   * Read what cancelling returns now. A new token is a new body, so it
   * clears the idempotency key. Resolves the quote, or null when there is none.
   */
  loadQuote: (orderId: string) => Promise<CancellationQuote | null>;
  /** The quote the client was shown went stale: read it again and say what changed. */
  requote: (orderId: string, shown: CancellationQuote | null) => Promise<void>;
  /** A refusal that arrived with the send rather than the read. */
  setQuoteRefusal: (refusal: QuoteRefusal) => void;
};

const EMPTY: Draft = {
  generation: 0,
  scope: null,
  kind: null,
  reason: "",
  evidence: [],
  qr: null,
  provider: null,
  accountName: "",
  ownershipConfirmed: false,
  idempotencyKey: null,
  destinationVersion: null,
  busy: false,
  error: null,
  quote: { phase: "idle" },
  quoteNotice: null,
};

const REFUND_UNREADABLE = "That image could not be read. Take the screenshot again, or pick it from Photos.";
const pickImage = () => pickAnyImage(REFUND_UNREADABLE);

const handles = new Map<string, api.UploadHandle>();

function cancelAll() {
  for (const handle of handles.values()) handle.cancel();
  handles.clear();
}

export const useRefundDraft = create<Draft & Actions>((set, get) => {
  let quoteSequence = 0;
  let qrSequence = 0;

  const clear = (scope: string | null) => {
    cancelAll();
    set({ ...EMPTY, scope, generation: get().generation + 1 });
  };

  /** Stream one image to `POST /files`, writing its progress through `write`. */
  const upload = (
    asset: api.UploadAsset & { size?: number },
    purpose: "refund_qr" | "refund_evidence",
    maxMiB: number,
    write: SlotWrite,
  ) => {
    const generation = get().generation;
    const { key, handle } = uploadImage({
      asset,
      purpose,
      maxMiB,
      write,
      stillCurrent: () => get().generation === generation,
      onSettled: (settled) => handles.delete(settled),
    });
    if (handle) handles.set(key, handle);
  };

  const edited = { idempotencyKey: null, error: null };

  return {
    ...EMPTY,
    bind: (scope) => {
      if (get().scope === scope) return;
      clear(scope);
    },
    reset: () => clear(null),
    setKind: (kind) => set({ kind, ...edited }),
    setReason: (reason) => set({ reason, ...edited }),
    setProvider: (provider) => {
      if (provider !== get().provider) set({ provider, ownershipConfirmed: false, ...edited });
    },
    setAccountName: (accountName) => {
      if (accountName !== get().accountName) set({ accountName, ownershipConfirmed: false, ...edited });
    },
    setOwnershipConfirmed: (ownershipConfirmed) => set({ ownershipConfirmed, ...edited }),
    pickQr: async () => {
      if (get().busy || !get().scope) return;
      const generation = get().generation;
      const ticket = ++qrSequence;
      const picked = await pickImage();
      if (!picked || get().generation !== generation || ticket !== qrSequence || get().busy) return;
      const previous = get().qr;
      if (previous) handles.get(previous.key)?.cancel();
      if ("error" in picked) {
        set({ qr: failedUpload(picked.error), ownershipConfirmed: false, ...edited });
        return;
      }
      set({ ownershipConfirmed: false, ...edited });
      upload(picked.asset, "refund_qr", REFUND_QR_MAX_MIB, (next) =>
        set((state) => {
          const slot = typeof next === "function" ? (state.qr ? next(state.qr) : null) : next;
          return { qr: slot, idempotencyKey: null };
        }),
      );
    },
    addEvidence: async () => {
      if (!get().scope || get().busy || get().evidence.length >= MAX_REFUND_EVIDENCE) return;
      const generation = get().generation;
      const picked = await pickImage();
      if (!picked || get().generation !== generation || get().busy || get().evidence.length >= MAX_REFUND_EVIDENCE) return;
      if ("error" in picked) {
        set({ error: picked.error });
        return;
      }
      set(edited);
      let key = "";
      upload(picked.asset, "refund_evidence", REFUND_EVIDENCE_MAX_MIB, (next) =>
        set((state) => {
          if (typeof next !== "function") key = next.key;
          return { evidence: writeSlot(state.evidence, key, next), idempotencyKey: null };
        }),
      );
    },
    retryQr: () => {
      const slot = get().qr;
      if (!slot) return;
      const generation = get().generation;
      set(edited);
      const handle = retryImage({
        slot,
        purpose: "refund_qr",
        write: (next) =>
          set((state) => {
            const qr = typeof next === "function" ? (state.qr ? next(state.qr) : null) : next;
            return { qr, idempotencyKey: null };
          }),
        stillCurrent: () => get().generation === generation,
        onSettled: (settled) => handles.delete(settled),
      });
      if (handle) handles.set(slot.key, handle);
    },
    retryEvidence: (key) => {
      const slot = get().evidence.find((row) => row.key === key);
      if (!slot) return;
      const generation = get().generation;
      set(edited);
      const handle = retryImage({
        slot,
        purpose: "refund_evidence",
        write: (next) => set((state) => ({ evidence: writeSlot(state.evidence, key, next), idempotencyKey: null })),
        stillCurrent: () => get().generation === generation,
        onSettled: (settled) => handles.delete(settled),
      });
      if (handle) handles.set(key, handle);
    },
    removeEvidence: (key) => {
      handles.get(key)?.cancel();
      handles.delete(key);
      set((state) => ({ evidence: state.evidence.filter((slot) => slot.key !== key), ...edited }));
    },
    keyForSend: (destinationVersion: number | null = null) => {
      const existing = get().idempotencyKey;
      if (existing && get().destinationVersion === destinationVersion) return existing;
      const key = api.newIdempotencyKey();
      set({ idempotencyKey: key, destinationVersion });
      return key;
    },
    setBusy: (busy) => set({ busy }),
    setError: (error) => set({ error }),
    loadQuote: async (orderId) => {
      if (get().scope !== `request:${orderId}`) return null;
      const generation = get().generation;
      const ticket = ++quoteSequence;
      const current = () => generation === get().generation && ticket === quoteSequence;
      set({ quote: { phase: "loading" }, quoteNotice: null, idempotencyKey: null });
      try {
        const quote = await api.getCancellationQuote(orderId);
        if (!current()) return null;
        set({ quote: { phase: "ready", quote }, idempotencyKey: null });
        return quote;
      } catch (error) {
        if (!current()) return null;
        const refusal = cancellationQuoteRefusal(error);
        set({
          quote: refusal
            ? { phase: "refused", refusal }
            : {
                phase: "failed",
                message: refundErrorMessage(error, "GRIDGO could not work out the refund just now. Check your connection and try again."),
              },
          idempotencyKey: null,
        });
        return null;
      }
    },
    requote: async (orderId, shown) => {
      const generation = get().generation;
      const fresh = await get().loadQuote(orderId);
      const latest = get().quote;
      if (!fresh || generation !== get().generation || latest.phase !== "ready" || latest.quote !== fresh) return;
      const amount = api.formatPhp(fresh.refund.totalMinor);
      set({
        quoteNotice:
          shown && shown.refund.totalMinor === fresh.refund.totalMinor
            ? `Your order changed. You still get back ${amount}. Please confirm again.`
            : `You now get back ${amount}. Please confirm again.`,
      });
    },
    setQuoteRefusal: (refusal) => {
      quoteSequence++;
      set({ quote: { phase: "refused", refusal }, quoteNotice: null, idempotencyKey: null });
    },
  };
});
