import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { create } from "zustand";

import { parsePickerResume, resumeFor, type PickerResumeRecord, type PickerResumeTarget } from "@/lib/pickerResume";

const KEY = "gridgo.client.pickerResume.v1";

type PickerResumeState = {
  /**
   * The signed-in account, set by the tab shell (`app/(tabs)/_layout.tsx`).
   * Held here rather than read from the session so that every upload screen
   * can use this store without loading the session.
   */
  userId: string | null;
  /** A system picker is in front: what is heavy behind it (a map) steps aside. */
  picking: boolean;
  /** Read back by a restarted app and not yet taken by the step it names. */
  restored: PickerResumeRecord | null;
  /** A restored step whose pick did not come back: it says so until the next pick. */
  lost: PickerResumeRecord["kind"] | null;
  /**
   * Before a picker opens: write down where it was opened from, and give the
   * screen behind it one frame to let go of a map. Awaited, so the record is
   * on disk before Android can close GRIDGO.
   */
  open: (target: PickerResumeTarget) => Promise<void>;
  /** The picker answered (a pick, a cancel or an error): nothing to come back to. */
  close: () => void;
  /** On the signed-in shell's start: who is signed in, and the step to return to, read once and removed. */
  take: (userId: string, now?: number) => Promise<PickerResumeRecord | null>;
  /** The shell is gone (signed out): no picker is written down for nobody. */
  signedOut: () => void;
  /** The step named in `restored` takes it, once. */
  consume: (matches: (record: PickerResumeRecord) => boolean) => PickerResumeRecord | null;
  /** Mark the restored step's pick as lost (`lost`), or clear it. */
  setLost: (kind: PickerResumeRecord["kind"] | null) => void;
};

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

export const usePickerResume = create<PickerResumeState>()((set, get) => ({
  userId: null,
  picking: false,
  restored: null,
  lost: null,
  open: async (target) => {
    set({ picking: true, lost: null });
    const userId = get().userId;
    // A browser tab is not closed behind its file dialog; and the dialog must open within the tap.
    if (Platform.OS === "web" || !userId) return;
    const record: PickerResumeRecord = { ...target, userId, at: Date.now() };
    await Promise.all([AsyncStorage.setItem(KEY, JSON.stringify(record)).catch(() => undefined), nextFrame()]);
  },
  close: () => {
    set({ picking: false });
    if (Platform.OS !== "web") void AsyncStorage.removeItem(KEY).catch(() => undefined);
  },
  take: async (userId, now = Date.now()) => {
    set({ userId });
    // Same process, picker still open: the record is this run's own.
    if (Platform.OS === "web" || get().picking) return null;
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY).catch(() => undefined);
    const record = resumeFor(parsePickerResume(raw), userId, now);
    set({ restored: record });
    return record;
  },
  consume: (matches) => {
    const record = get().restored;
    if (!record || !matches(record)) return null;
    set({ restored: null });
    return record;
  },
  setLost: (kind) => set({ lost: kind }),
  signedOut: () => set({ userId: null, restored: null, lost: null }),
}));
