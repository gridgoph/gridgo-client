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
import { dropHeldLink, linkIsHeld } from "@/store/heldLink";
import { linkRepeats, useOrderResume } from "@/store/orderResume";

const KEY = "gridgo.client.pickerResume.v1";
/** A regular checkout's own place, so it and an Express order never replace each other's. */
const CHECKOUT_KEY = "gridgo.client.pickerResume.checkout.v1";
const keyOf = (kind: PickerResumeTarget["kind"]) => (kind === "checkout_receipt" ? CHECKOUT_KEY : KEY);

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
    for (const key of [KEY, CHECKOUT_KEY]) {
      const current = parsePickerResume(await AsyncStorage.getItem(key));
      if (current?.attemptId !== attemptId) continue;
      await AsyncStorage.removeItem(key);
      return true;
    }
    return false;
  });
}

let attemptSeq = 0;

type PickerAttempt = { id: string; orderId: string | null; launched: boolean };
/** `closed`: the picker was closed without choosing anything. */
type Receipt = Extract<PickerResumeRecord, { kind: "express_receipt" }> & { closed?: boolean };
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
  offer: Receipt | null;
  /** The same for a regular checkout whose receipt did not come back. */
  checkoutOffer: CheckoutReceipt | null;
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
  claim: () => Promise<Receipt | null>;
  /** The same for `checkoutOffer`: true when checkout has something to open for. */
  claimCheckout: () => Promise<boolean>;
  /** The card was closed, or the payment is no longer there to come back to. */
  dismiss: () => Promise<void>;
  dismissCheckout: () => Promise<void>;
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

const CHECKOUT_CLEARED = { checkoutOffer: null, checkout: null } as const;
const EXPRESS_CLEARED = { offer: null, offerOrder: null, receipt: null, artwork: null } as const;
const CLEARED = { attempt: null, recovered: null, ...EXPRESS_CLEARED, ...CHECKOUT_CLEARED } as const;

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
    // A new pick ends what the last one of its own kind left; the other kind keeps its place.
    const regular = target.kind === "checkout_receipt";
    const { recovered } = get();
    const replaced = recovered !== null && (recovered.kind === "checkout_receipt") === regular;
    if (replaced) discardRecovery(recovered);
    if (regular) discardRecovery(get().checkout);
    else {
      discardRecovery(get().receipt);
      discardRecovery(get().artwork);
    }
    set({ ...(regular ? CHECKOUT_CLEARED : EXPRESS_CLEARED), ...(replaced ? { recovered: null } : {}), attempt: { id: attemptId, orderId: target.kind === "express_receipt" ? target.orderId : null, launched: false } });
    const owner = get().owner;
    // A browser tab is not closed behind its file dialog, and the dialog must open within the tap.
    if (native() && owner) {
      const { opener } = useOrderResume.getState();
      const record: PickerResumeRecord = { ...target, attemptId, userId: owner, at: Date.now(), ...(opener !== null ? { openedBy: opener } : {}) };
      await Promise.all([
        serial(() => AsyncStorage.setItem(keyOf(target.kind), JSON.stringify(record))).catch(() => undefined),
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
    const basketOffer = get().checkoutOffer;
    if (basketOffer && !resumeFor(basketOffer, owner, Date.now())) await get().dismissCheckout();
    // Focus and session restore can read together. Pair the single-use
    // native result with its own record while holding the storage queue.
    await serial(async () => {
      if (!live() || get().recovered || (get().offer && get().checkoutOffer)) return;
      const raw = get().offer ? null : await AsyncStorage.getItem(KEY);
      const checkoutRaw = get().checkoutOffer ? null : await AsyncStorage.getItem(CHECKOUT_KEY);
      if ((!raw && !checkoutRaw) || !live()) return;
      const usable = <T extends PickerResumeRecord>(record: T | null) =>
        record && resumeFor(record, owner, Date.now()) && !windowClosed(record) ? record : null;
      const parsed = parsePickerResume(raw);
      let record = usable(parsed?.kind === "checkout_receipt" ? null : parsed);
      const parsedCheckout = parsePickerResume(checkoutRaw);
      let basket = usable(parsedCheckout?.kind === "checkout_receipt" ? parsedCheckout : null);
      // One native answer is held, for the picker opened last; asking for another's would lose it.
      const last = basket && (!record || basket.at >= record.at) ? basket : record;
      const answer = last ? await androidPicker()?.takeResult(last.attemptId) : null;
      if (!live()) return;
      const assets = answer && "assets" in answer ? answer.assets : null;
      const unread = answer != null && "failed" in answer;
      const back = (from: PickerResumeRecord) => (from === last && (assets?.length || (unread && from.kind !== "express_receipt" && from.kind !== "express_files"))
        ? { ...from, assets: assets ?? [] } : null);
      const canceled = record !== null && record === last && !!answer && "canceled" in answer && answer.canceled;
      // A closed picker still offers the way back to a payment: Express has minutes left, and checkout lost what was typed there.
      record = canceled && record?.kind !== "express_receipt" ? null : usable(record);
      basket = usable(basket);
      if (!record && !basket) clearPendingPicks();
      // Checkout's record goes when its basket has been read and the file is handed over.
      if (raw && record?.kind !== "express_receipt") await AsyncStorage.removeItem(KEY);
      if (checkoutRaw && !basket) await AsyncStorage.removeItem(CHECKOUT_KEY);
      if (!live()) return;
      // A file came back, so the client was at that step: the link Android repeats does not cover it.
      // A record without a mark is from an older version, or from a run no link started.
      const returned = [record, basket].find((from) => from && back(from));
      if (returned && (returned.openedBy === undefined || linkRepeats(returned.openedBy))) dropHeldLink();
      if (record) set({ offer: record.kind === "express_receipt" ? { ...record, ...(canceled ? { closed: true } : {}) } : null, offerOrder: null, recovered: back(record) });
      if (basket) {
        const recovered = back(basket);
        set(recovered ? { recovered } : { checkoutOffer: basket });
        get().basketMoved();
        // Still offered, so its card on Home goes before the link too.
        if (get().checkoutOffer && linkRepeats(basket.openedBy)) dropHeldLink();
      }
    }).catch(() => undefined);
    offer = get().offer;
    if (!offer || !live()) return;
    const attemptId = offer.attemptId;
    try {
      const order = await api.getOrder(offer.orderId);
      if (!live() || get().offer?.attemptId !== attemptId) return;
      if (!resumeFor(offer, owner, Date.now()) || windowClosed(offer) || !stillDue(order) || order.id !== offer.orderId) {
        await get().dismiss();
        return;
      }
      // The payment is still due: its card goes before the link Android repeats.
      if (linkRepeats(offer.openedBy)) dropHeldLink();
      // Until GRIDGO confirms the order, a second restart must still have
      // the original Home fallback even if the native result was consumed.
      if (get().recovered?.attemptId === attemptId && !(await removeIfAttempt(attemptId))) return;
      if (live() && get().offer?.attemptId === attemptId) set({ offerOrder: order });
    } catch {
      // Unconfirmed: the card stays hidden until a read answers. The payment may still be due, so the repeated link stays closed.
      if (live() && get().offer?.attemptId === attemptId && linkRepeats(offer.openedBy)) dropHeldLink();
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
    const { checkoutOffer, recovered, checkout } = get();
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
    if (!checkoutOffer) return;
    const standing = basketStanding(checkoutOffer);
    if (standing === "gone") void get().dismissCheckout();
    else if (standing === "changed" && (checkoutOffer.reference || checkoutOffer.askedMinor !== null)) {
      set({ checkoutOffer: forBasket(checkoutOffer) });
      void removeIfAttempt(checkoutOffer.attemptId).catch(() => false);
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
    set({ offer: null, offerOrder: null, ...(get().recovered?.attemptId === offer.attemptId ? { recovered: null } : {}) });
    return offer;
  },

  dismiss: async () => {
    const offer = get().offer;
    if (!offer) return;
    // A checkout's returned file is not this payment's to throw away.
    const { recovered } = get();
    const own = recovered?.attemptId === offer.attemptId;
    if (own) discardRecovery(recovered);
    set({ offer: null, offerOrder: null, ...(own ? { recovered: null } : {}) });
    await removeIfAttempt(offer.attemptId).catch(() => false);
  },

  claimCheckout: async () => {
    const offer = get().checkoutOffer;
    if (!offer || basketStanding(offer) === "unread") return false;
    const generation = liveGeneration();
    // Already gone from disk when the basket changed under the card.
    await removeIfAttempt(offer.attemptId).catch(() => false);
    if (liveGeneration() !== generation || get().checkoutOffer?.attemptId !== offer.attemptId) return false;
    const kept = resumeFor(offer, get().owner, Date.now()) && forBasket(offer);
    set({ checkoutOffer: null, checkout: kept && { ...kept, assets: [] } });
    return kept !== null;
  },

  dismissCheckout: async () => {
    const offer = get().checkoutOffer;
    if (!offer) return;
    set({ checkoutOffer: null });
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
    if (native()) void serial(() => Promise.all([KEY, CHECKOUT_KEY].map((key) => AsyncStorage.removeItem(key)))).catch(() => undefined);
  },
}));

/**
 * Settles once a closed run's record and its file have been read. `load` joins
 * the queue before it first waits, so this turn comes right after it. Only an
 * Express payment that a held link may be repeated over waits for its order
 * too: whether it is still due decides if that link opens.
 */
export async function pickerRead(): Promise<void> {
  const loaded = usePickerResume.getState().load();
  await serial(async () => undefined);
  const { offer } = usePickerResume.getState();
  if (offer && linkIsHeld() && linkRepeats(offer.openedBy)) await loaded.catch(() => undefined);
}

// A launched picker is over once GRIDGO is in front again, answered or not: a
// picker whose answer never arrives (the activity was recreated) must not hold
// the map down. Before launch, the app never left, so nothing is released.
AppState?.addEventListener?.("change", (state) => {
  if (state === "active") usePickerResume.getState().release();
});

// Ordered, emptied out, replaced or changed: what was saved for a basket goes with it.
useCart.subscribe(() => usePickerResume.getState().basketMoved());
