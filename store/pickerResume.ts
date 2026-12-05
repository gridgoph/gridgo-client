import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import * as api from "@/lib/api";
import {
  parsePickerResume,
  resumeFor,
  type PickerResumeRecord,
  type PickerResumeTarget,
} from "@/lib/pickerResume";

const KEY = "gridgo.client.pickerResume.v1";

/**
 * Every read and remove of the record runs one after another, so two claims
 * can never both see it and a remove always lands before the next read.
 */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

let attemptSeq = 0;

type PickerResumeState = {
  /** The signed-in account (set by the session's identity subscriber). */
  owner: string | null;
  /**
   * The picker attempt now in front, if any. While it is set, a heavy map
   * behind it steps aside; it is released on every exit (answer, error, the
   * app coming back to the foreground, sign-out).
   */
  attempt: string | null;
  /** A record from a closed run, offered on Home. */
  offer: PickerResumeRecord | null;
  /** The receipt offer's order, read again before the card shows. */
  offerOrder: api.Order | null;
  /** A claimed Files record, waiting for the Express route to take it. */
  restored: PickerResumeRecord | null;
  /** A line for the Files step after a restore (files that did not come back). */
  filesNote: string | null;

  /** Before a picker opens: write the step down. Null when another picker is already open. */
  begin: (target: PickerResumeTarget) => Promise<string | null>;
  /** That attempt's picker answered: its record goes, the map comes back. */
  end: (attemptId: string) => Promise<void>;
  /** Back in the foreground: nothing is in front of GRIDGO any more. */
  release: () => void;
  /** Home's start: read a record a closed run left, and (for a receipt) its order. */
  load: (now?: number) => Promise<void>;
  /** The card was tapped: the record is removed first, then returned. Null if it could not be. */
  claim: () => Promise<PickerResumeRecord | null>;
  /** The card was closed, or the step is no longer there to come back to. */
  dismiss: () => Promise<void>;
  /** The Express route takes a claimed Files record, once. */
  consumeFiles: () => PickerResumeRecord | null;
  setFilesNote: (note: string | null) => void;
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

const CLEARED = { attempt: null, offer: null, offerOrder: null, restored: null, filesNote: null } as const;

export const usePickerResume = create<PickerResumeState>()((set, get) => ({
  owner: null,
  ...CLEARED,

  begin: async (target) => {
    if (get().attempt) return null;
    const attemptId = `pick_${Date.now()}_${++attemptSeq}`;
    set({ attempt: attemptId });
    const owner = get().owner;
    // A browser tab is not closed behind its file dialog, and the dialog must open within the tap.
    if (!native() || !owner) return attemptId;
    const record: PickerResumeRecord = { ...target, attemptId, userId: owner, at: Date.now() };
    await Promise.all([
      serial(() => AsyncStorage.setItem(KEY, JSON.stringify(record))).catch(() => undefined),
      nextFrame(),
    ]);
    return attemptId;
  },

  end: async (attemptId) => {
    if (get().attempt === attemptId) set({ attempt: null });
    if (!native()) return;
    await serial(async () => {
      const record = parsePickerResume(await AsyncStorage.getItem(KEY));
      if (record?.attemptId === attemptId) await AsyncStorage.removeItem(KEY);
    }).catch(() => undefined);
  },

  release: () => set({ attempt: null }),

  load: async (now = Date.now()) => {
    const owner = get().owner;
    if (!native() || !owner || get().attempt) return;
    const record = await serial(async () => {
      const raw = await AsyncStorage.getItem(KEY);
      if (!raw) return null;
      const usable = resumeFor(parsePickerResume(raw), owner, now);
      // Another account's, too old or unreadable: nothing to offer, ever.
      if (!usable) await AsyncStorage.removeItem(KEY);
      return usable;
    }).catch(() => null);
    // Signed out, another account, or a picker opened while reading: not this offer.
    if (!record || get().owner !== owner || get().attempt) return;
    set({ offer: record, offerOrder: null });
    if (record.kind !== "express_receipt") return;
    try {
      const order = await api.getOrder(record.orderId);
      if (get().offer?.attemptId === record.attemptId && get().owner === owner) set({ offerOrder: order });
    } catch {
      // Unconfirmed: no card this time; the record waits for the next Home.
    }
  },

  claim: async () => {
    const offer = get().offer;
    if (!offer) return null;
    const removed = await serial(async () => {
      const current = parsePickerResume(await AsyncStorage.getItem(KEY));
      if (current?.attemptId !== offer.attemptId) return false;
      await AsyncStorage.removeItem(KEY);
      return true;
    }).catch(() => false);
    if (!removed || get().offer?.attemptId !== offer.attemptId || get().owner !== offer.userId) return null;
    set({ offer: null, offerOrder: null, restored: offer.kind === "express_files" ? offer : null, filesNote: null });
    return offer;
  },

  dismiss: async () => {
    const offer = get().offer;
    if (!offer) return;
    set({ offer: null, offerOrder: null });
    await serial(async () => {
      const current = parsePickerResume(await AsyncStorage.getItem(KEY));
      if (current?.attemptId === offer.attemptId) await AsyncStorage.removeItem(KEY);
    }).catch(() => undefined);
  },

  consumeFiles: () => {
    const record = get().restored;
    if (!record || record.kind !== "express_files" || record.userId !== get().owner) return null;
    set({ restored: null });
    return record;
  },

  setFilesNote: (note) => set({ filesNote: note }),

  setOwner: (owner) => {
    if (owner === get().owner) return;
    set({ owner, ...CLEARED });
  },

  signedOut: () => {
    set({ owner: null, ...CLEARED });
    if (native()) void serial(() => AsyncStorage.removeItem(KEY)).catch(() => undefined);
  },
}));

// The picker is gone once GRIDGO is in front again, answered or not: a picker
// whose answer never arrives (the activity was recreated) must not hold the map down.
AppState?.addEventListener?.("change", (state) => {
  if (state === "active") usePickerResume.getState().release();
});
