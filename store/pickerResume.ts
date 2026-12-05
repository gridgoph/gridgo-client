import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import * as api from "@/lib/api";
import { liveGeneration } from "@/lib/live";
import {
  parsePickerResume,
  receiptStillDue,
  resumeFor,
  type PickerResumeRecord,
  type PickerResumeTarget,
} from "@/lib/pickerResume";
import { serverClockKnown, serverNow } from "@/lib/serverClock";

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

type PickerAttempt = { id: string; orderId: string; launched: boolean };

type PickerResumeState = {
  /** The signed-in account (set by the session's identity subscriber). */
  owner: string | null;
  /**
   * The one receipt picker attempt in progress. While it is set, the map
   * behind the pay panel steps aside, and no second picker opens.
   */
  attempt: PickerAttempt | null;
  /** A record from a closed run, offered on Home. */
  offer: PickerResumeRecord | null;
  /** The offer's order as GRIDGO last answered it. */
  offerOrder: api.Order | null;

  /**
   * Before the picker opens: write the order down. Null when another picker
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
  claim: () => Promise<PickerResumeRecord | null>;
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

const CLEARED = { attempt: null, offer: null, offerOrder: null } as const;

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
    set({ attempt: { id: attemptId, orderId: target.orderId, launched: false } });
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
    if (offer && !resumeFor(offer, owner, Date.now())) {
      await get().dismiss();
      return;
    }
    if (!offer) {
      const now = Date.now();
      const record = await serial(async () => {
        const raw = await AsyncStorage.getItem(KEY);
        if (!raw) return null;
        const usable = resumeFor(parsePickerResume(raw), owner, now);
        // Another account's, too old or unreadable: nothing to offer, ever.
        if (!usable) await AsyncStorage.removeItem(KEY);
        return usable;
      }).catch(() => null);
      if (!record || !live()) return;
      set({ offer: record, offerOrder: null });
      offer = record;
    }
    const attemptId = offer.attemptId;
    try {
      const order = await api.getOrder(offer.orderId);
      if (live() && get().offer?.attemptId === attemptId) set({ offerOrder: order });
    } catch {
      // Unconfirmed: the card stays hidden until a read answers.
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
    set({ offer: null, offerOrder: null });
    return offer;
  },

  dismiss: async () => {
    const offer = get().offer;
    if (!offer) return;
    set({ offer: null, offerOrder: null });
    await removeIfAttempt(offer.attemptId).catch(() => false);
  },

  setOwner: (owner) => {
    if (owner === get().owner) return;
    set({ owner, ...CLEARED });
  },

  signedOut: () => {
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
