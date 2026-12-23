import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import * as api from "@/lib/api";
import { androidPicker, clearPendingPicks, discardPickerCopy, type PickedAsset } from "@/lib/expressPicker";
import { liveGeneration } from "@/lib/live";
import {
  parsePickerResume,
  payWindowClosed,
  receiptStillDue,
  resumeFor,
  type PickerResumeRecord,
  type PickerResumeTarget,
} from "@/lib/pickerResume";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { useCart } from "@/store/cart";

const KEY = "gridgo.client.pickerResume.v1";

/**
 * Every read, write and remove of the record runs one after another, so two
 * claims can never both see it and a remove always lands before the next read.
 */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Removes the record only if it is still the one this attempt wrote. */
function removeIfAttempt(attemptId: string): Promise<boolean> {
  return serial(async () => {
    const current = parsePickerResume(await AsyncStorage.getItem(KEY));
    if (current?.attemptId !== attemptId) return false;
    await AsyncStorage.removeItem(KEY);
    return true;
  });
}

let attemptSeq = 0;

type PickerAttempt = { id: string; orderId: string | null; launched: boolean };
type Receipt = Extract<PickerResumeRecord, { kind: "express_receipt" }>;
type CheckoutReceipt = Extract<PickerResumeRecord, { kind: "checkout_receipt" }>;
/** No assets means the file did not come back: checkout says so. */
type CheckoutRecovery = CheckoutReceipt & { assets: PickedAsset[] };
type Recovery = PickerResumeRecord & { assets: PickedAsset[] };
/** No assets means Android could not read the file: the item's screen says so. */
type ArtworkRecovery = Extract<PickerResumeRecord, { kind: "artwork" }> & { assets: PickedAsset[] };

function discardRecovery(result: Recovery | null) {
  result?.assets.forEach(({ uri }) => discardPickerCopy(uri));
  if (result?.kind === "express_files") result.pending?.forEach(({ asset }) => discardPickerCopy(asset.uri));
}

/** Whether an Express receipt's pay window has closed; nothing else has one. */
const windowClosed = (record: PickerResumeRecord) => record.kind === "express_receipt" && payWindowClosed(record.payBy);

/**
 * The basket a checkout receipt was picked for, against the one on this phone:
 * `unread` until GRIDGO has answered for it, `gone` once it is an order or
 * another basket, `changed` once anything in it moved.
 */
export function basketStanding(record: CheckoutReceipt): "unread" | "same" | "changed" | "gone" {
  const { hydrated, cartId, cart } = useCart.getState();
  if (!hydrated) return "unread";
  if (cartId !== record.cartId) return "gone";
  if (cart?.id !== cartId) return "unread";
  if (cart.state !== "draft") return "gone";
  return cart.version === record.cartVersion ? "same" : "changed";
}

/** What may still go into this basket. A changed one gets no old file or reference, only the word to add it again. */
function forBasket<T extends CheckoutReceipt>(record: T): T | null {
  const standing = basketStanding(record);
  if (standing === "same") return record;
  if ("assets" in record) discardRecovery(record as unknown as Recovery);
  if (standing !== "changed") return null;
  return { ...record, reference: "", askedMinor: null, ...("assets" in record ? { assets: [] } : {}) };
}

type PickerResumeState = {
  /** The signed-in account (set by the session's identity subscriber). */
  owner: string | null;
  /**
   * The one recoverable picker attempt in progress. While it is set, the map
   * behind the pay panel steps aside, and no second picker opens.
   */
  attempt: PickerAttempt | null;
  /** A record from a closed run, offered on Home. */
  offer: Receipt | CheckoutReceipt | null;
  /** Only a matching Android result can reopen a step automatically. */
  recovered: Recovery | null;
  openRecovered: () => Recovery | null;
  /** Handoff to the matching order's payment form after navigation. */
  receipt: (Receipt & { assets: PickedAsset[] }) | null;
  takeReceipt: (orderId: string) => (Receipt & { assets: PickedAsset[] }) | null;
  /** Handoff to the matching basket item's Artwork step after navigation. */
  artwork: ArtworkRecovery | null;
  takeArtwork: (lineId: string) => ArtworkRecovery | null;
  /** Handoff to the same basket's checkout after navigation. */
  checkout: CheckoutRecovery | null;
  takeCheckout: (cartId: string) => CheckoutRecovery | null;
  /** The basket was read, changed, ordered or let go: a checkout receipt saved for it follows. */
  basketMoved: () => void;
  /** The offer's order as GRIDGO last answered it. */
  offerOrder: api.Order | null;

  /**
   * Before the picker opens: save the draft or order. Null when another picker
   * is open, or the account changed while it was being written.
   */
  begin: (target: PickerResumeTarget) => Promise<string | null>;
  /** The picker is being shown now: from here a return to the foreground ends it. */
  launched: (attemptId: string) => void;
  /** The picker answered (a pick, a cancel or an error): the record goes, the map comes back. */
  settled: (attemptId: string) => Promise<void>;
  /** GRIDGO is in front again: a launched picker is over, answered or not. */
  release: () => void;
  /** Home's start, focus and order updates: read a closed run's record and its order again. */
  load: () => Promise<void>;
  /**
   * The card was tapped: the record's age and the order are checked again,
   * the record is removed, then returned. Null when it is no longer due or
   * could not be removed.
   */
  claim: () => Promise<Receipt | CheckoutReceipt | null>;
  /** The card was closed, or the payment is no longer there to come back to. */
  dismiss: () => Promise<void>;
  /** The identity changed: nothing in memory belongs to the new account. */
  setOwner: (owner: string | null) => void;
  /** A real sign-out: memory and the stored record both go. */
  signedOut: () => void;
};

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

const native = () => Platform.OS !== "web";

const CLEARED = { attempt: null, offer: null, offerOrder: null, recovered: null, receipt: null, artwork: null, checkout: null } as const;

/** Whether the order still waits on this client's QR receipt, on GRIDGO's clock. */
function stillDue(order: api.Order): boolean {
  return receiptStillDue(order, serverNow().getTime(), serverClockKnown()) !== null;
}

export const usePickerResume = create<PickerResumeState>()((set, get) => ({
  owner: null,
  ...CLEARED,

  begin: async (target) => {
    if (get().attempt) return null;
    const generation = liveGeneration();
    const attemptId = `pick_${Date.now()}_${++attemptSeq}`;
    discardRecovery(get().recovered);
    discardRecovery(get().receipt);
    discardRecovery(get().artwork);
    discardRecovery(get().checkout);
    set({ ...CLEARED, attempt: { id: attemptId, orderId: target.kind === "express_receipt" ? target.orderId : null, launched: false } });
    const owner = get().owner;
    // A browser tab is not closed behind its file dialog, and the dialog must open within the tap.
    if (native() && owner) {
      const record: PickerResumeRecord = { ...target, attemptId, userId: owner, at: Date.now() };
      await Promise.all([
        serial(() => AsyncStorage.setItem(KEY, JSON.stringify(record))).catch(() => undefined),
        nextFrame(),
      ]);
    }
    // Signed out, another account, or released while writing: this picker does not open.
    if (liveGeneration() !== generation || get().attempt?.id !== attemptId) {
      if (get().attempt?.id === attemptId) set({ attempt: null });
      if (native()) await removeIfAttempt(attemptId).catch(() => false);
      return null;
    }
    return attemptId;
  },

  launched: (attemptId) => {
    const attempt = get().attempt;
    if (attempt?.id === attemptId) set({ attempt: { ...attempt, launched: true } });
  },

  settled: async (attemptId) => {
    if (get().attempt?.id === attemptId) set({ attempt: null });
    if (native()) await removeIfAttempt(attemptId).catch(() => false);
  },

  release: () => {
    if (get().attempt?.launched) set({ attempt: null });
  },

  load: async () => {
    const generation = liveGeneration();
    const owner = get().owner;
    if (!native() || !owner || get().attempt) return;
    const live = () => liveGeneration() === generation && get().owner === owner && !get().attempt;
    let offer = get().offer;
    if (offer && (!resumeFor(offer, owner, Date.now()) || windowClosed(offer))) {
      await get().dismiss();
      return;
    }
    if (!offer) {
      // Focus and session restore can read together. Pair the single-use
      // native result with its own record while holding the storage queue.
      await serial(async () => {
        if (!live() || get().offer || get().recovered) return;
        const raw = await AsyncStorage.getItem(KEY);
        if (!raw || !live()) return;
        const record = resumeFor(parsePickerResume(raw), owner, Date.now());
        if (!record || windowClosed(record)) {
          clearPendingPicks();
          await AsyncStorage.removeItem(KEY);
          return;
        }
        const answer = await androidPicker()?.takeResult(record.attemptId);
        if (!live()) return;
        const assets = answer && "assets" in answer ? answer.assets : null;
        // A checkout lost what was typed and added before, so a closed picker still offers the way back.
        const canceled = answer && "canceled" in answer && answer.canceled && record.kind !== "checkout_receipt";
        if (canceled || !resumeFor(record, owner, Date.now()) || windowClosed(record)) {
          clearPendingPicks();
          await AsyncStorage.removeItem(KEY);
          return;
        }
        const checkout = record.kind === "checkout_receipt";
        // Checkout's record goes when its basket has been read and the file is handed over.
        if (record.kind !== "express_receipt" && !checkout) await AsyncStorage.removeItem(KEY);
        if (!live()) return;
        const unread = (record.kind === "artwork" || checkout) && answer != null && "failed" in answer;
        const recovered = assets?.length || unread ? { ...record, assets: assets ?? [] } : null;
        set({
          offer: record.kind === "express_receipt" || (record.kind === "checkout_receipt" && !recovered) ? record : null,
          offerOrder: null,
          recovered,
        });
        if (checkout) get().basketMoved();
      }).catch(() => undefined);
      offer = get().offer;
      if (!offer || !live()) return;
    }
    // A basket is read by its own store, never as an order.
    if (offer.kind === "checkout_receipt") return;
    const attemptId = offer.attemptId;
    try {
      const order = await api.getOrder(offer.orderId);
      if (!live() || get().offer?.attemptId !== attemptId) return;
      if (!resumeFor(offer, owner, Date.now()) || windowClosed(offer) || !stillDue(order) || order.id !== offer.orderId) {
        await get().dismiss();
        return;
      }
      // Until GRIDGO confirms the order, a second restart must still have
      // the original Home fallback even if the native result was consumed.
      if (get().recovered && !(await removeIfAttempt(attemptId))) return;
      if (live() && get().offer?.attemptId === attemptId) set({ offerOrder: order });
    } catch {
      // Unconfirmed: the card stays hidden until a read answers.
    }
  },

  openRecovered: () => {
    const { recovered, offerOrder, owner } = get();
    if (!recovered) return null;
    if (recovered.kind === "express_receipt" && !offerOrder) return null;
    if (recovered.kind === "checkout_receipt") {
      if (basketStanding(recovered) === "unread") return null;
      set({ recovered: null });
      void removeIfAttempt(recovered.attemptId).catch(() => false);
      if (!resumeFor(recovered, owner, Date.now())) {
        discardRecovery(recovered);
        return null;
      }
      const checkout = forBasket(recovered as CheckoutRecovery);
      set({ checkout });
      return checkout;
    }
    set({ recovered: null, offer: null, offerOrder: null });
    if (!resumeFor(recovered, owner, Date.now()) || (recovered.kind === "express_receipt" &&
        (!offerOrder || offerOrder.id !== recovered.orderId || !stillDue(offerOrder) || payWindowClosed(recovered.payBy)))) {
      discardRecovery(recovered);
      return null;
    }
    if (recovered.kind === "express_receipt") set({ receipt: recovered });
    if (recovered.kind === "artwork") set({ artwork: recovered });
    return recovered;
  },

  takeReceipt: (orderId) => {
    const { receipt, owner } = get();
    if (!receipt || receipt.orderId !== orderId) return null;
    set({ receipt: null });
    if (resumeFor(receipt, owner, Date.now()) && !payWindowClosed(receipt.payBy)) return receipt;
    discardRecovery(receipt);
    return null;
  },

  takeArtwork: (lineId) => {
    const { artwork, owner } = get();
    if (!artwork || artwork.lineId !== lineId) return null;
    set({ artwork: null });
    if (resumeFor(artwork, owner, Date.now())) return artwork;
    discardRecovery(artwork);
    return null;
  },

  takeCheckout: (cartId) => {
    const { checkout, owner } = get();
    if (!checkout || checkout.cartId !== cartId || basketStanding(checkout) === "unread") return null;
    set({ checkout: null });
    if (resumeFor(checkout, owner, Date.now())) return forBasket(checkout);
    discardRecovery(checkout);
    return null;
  },

  basketMoved: () => {
    const { offer, recovered, checkout } = get();
    // A file that came back is settled by `openRecovered` and `takeCheckout`; only a basket that is gone ends it here.
    if (recovered?.kind === "checkout_receipt" && basketStanding(recovered) === "gone") {
      discardRecovery(recovered);
      set({ recovered: null });
      void removeIfAttempt(recovered.attemptId).catch(() => false);
    }
    if (checkout && basketStanding(checkout) === "gone") {
      discardRecovery(checkout);
      set({ checkout: null });
    }
    if (offer?.kind !== "checkout_receipt") return;
    const standing = basketStanding(offer);
    if (standing === "gone") void get().dismiss();
    else if (standing === "changed" && (offer.reference || offer.askedMinor !== null)) {
      set({ offer: forBasket(offer) });
      void removeIfAttempt(offer.attemptId).catch(() => false);
    }
  },

  claim: async () => {
    const offer = get().offer;
    const generation = liveGeneration();
    if (!offer) return null;
    const live = () => liveGeneration() === generation && get().offer?.attemptId === offer.attemptId;
    // One clock per question: the record's age on the phone's, the pay window on GRIDGO's.
    if (!resumeFor(offer, get().owner, Date.now())) {
      await get().dismiss();
      return null;
    }
    if (offer.kind === "checkout_receipt") {
      if (basketStanding(offer) === "unread") return null;
      // Already gone from disk when the basket changed under the card.
      await removeIfAttempt(offer.attemptId).catch(() => false);
      if (!live()) return null;
      const kept = forBasket(offer);
      set({ offer: null, checkout: kept && { ...kept, assets: [] } });
      return kept;
    }
    let order: api.Order;
    try {
      order = await api.getOrder(offer.orderId);
    } catch {
      return null;
    }
    if (!live()) return null;
    if (!stillDue(order)) {
      set({ offerOrder: order });
      await get().dismiss();
      return null;
    }
    const removed = await removeIfAttempt(offer.attemptId).catch(() => false);
    if (!removed || !live()) return null;
    set({ offer: null, offerOrder: null, recovered: null });
    return offer;
  },

  dismiss: async () => {
    const offer = get().offer;
    if (!offer) return;
    discardRecovery(get().recovered);
    set({ offer: null, offerOrder: null, recovered: null });
    await removeIfAttempt(offer.attemptId).catch(() => false);
  },

  setOwner: (owner) => {
    if (owner === get().owner) return;
    if (get().owner) clearPendingPicks();
    set({ owner, ...CLEARED });
  },

  signedOut: () => {
    clearPendingPicks();
    set({ owner: null, ...CLEARED });
    if (native()) void serial(() => AsyncStorage.removeItem(KEY)).catch(() => undefined);
  },
}));

// A launched picker is over once GRIDGO is in front again, answered or not: a
// picker whose answer never arrives (the activity was recreated) must not hold
// the map down. Before launch, the app never left, so nothing is released.
AppState?.addEventListener?.("change", (state) => {
  if (state === "active") usePickerResume.getState().release();
});

// Ordered, emptied out, replaced or changed: what was saved for a basket goes with it.
useCart.subscribe(() => usePickerResume.getState().basketMoved());
