import { create } from "zustand";

import type * as api from "@/lib/api";
import { failedUpload, retryImage, uploadImage, writeSlot, type ImageUpload } from "@/lib/imageUpload";
import { MAX_PROBLEM_PHOTOS, PROBLEM_PHOTO_MAX_MIB } from "@/lib/issueWindow";
import { pickImage } from "@/lib/pickImage";

/**
 * The photos going with a problem report, uploaded the way refund evidence
 * is (`refund_evidence`). Held in a store rather than the card's own state so
 * an upload answering after the picker closes still reaches the screen, and
 * so leaving the order and coming back keeps what was already sent.
 */
type State = {
  /** The order these photos belong to. A different order starts empty. */
  orderId: string | null;
  generation: number;
  picking: boolean;
  photos: ImageUpload[];
};

type Actions = {
  reset: () => void;
  /** Pick and upload one photo for this order's report. Another order's photos are dropped first. */
  addPhoto: (orderId: string) => Promise<void>;
  removePhoto: (key: string) => void;
  /** Send a failed photo again: same file, no picker. */
  retryPhoto: (key: string) => void;
};

const UNREADABLE = "That photo could not be read. Take it again, or pick it from Photos.";

const handles = new Map<string, api.UploadHandle>();

function cancelAll() {
  for (const handle of handles.values()) handle.cancel();
  handles.clear();
}

export const useProblemReport = create<State & Actions>((set, get) => ({
  orderId: null,
  generation: 0,
  picking: false,
  photos: [],
  reset: () => {
    cancelAll();
    set({ orderId: null, generation: get().generation + 1, picking: false, photos: [] });
  },
  addPhoto: async (orderId) => {
    if (get().orderId !== orderId) {
      get().reset();
      set({ orderId });
    }
    if (get().picking || get().photos.length >= MAX_PROBLEM_PHOTOS) return;
    // The native picker can outlive a session or a switch away and back
    // to this same order. Do not upload the old selection under a new identity.
    const generation = get().generation;
    set({ picking: true });
    const picked = await pickImage(UNREADABLE).finally(() => {
      if (get().generation === generation) set({ picking: false });
    });
    if (!picked || get().generation !== generation || get().photos.length >= MAX_PROBLEM_PHOTOS) return;
    if ("error" in picked) {
      set((state) => ({ photos: [...state.photos, failedUpload(picked.error)] }));
      return;
    }
    let key = "";
    const started = uploadImage({
      asset: picked.asset,
      purpose: "refund_evidence",
      maxMiB: PROBLEM_PHOTO_MAX_MIB,
      write: (next) =>
        set((state) => {
          if (typeof next !== "function") key = next.key;
          return { photos: writeSlot(state.photos, key, next) };
        }),
      stillCurrent: () => get().generation === generation,
      onSettled: (settled) => handles.delete(settled),
    });
    if (started.handle) handles.set(started.key, started.handle);
  },
  retryPhoto: (key) => {
    const slot = get().photos.find((photo) => photo.key === key);
    const generation = get().generation;
    if (!slot) return;
    const handle = retryImage({
      slot,
      purpose: "refund_evidence",
      write: (next) => set((state) => ({ photos: writeSlot(state.photos, key, next) })),
      stillCurrent: () => get().generation === generation,
      onSettled: (settled) => handles.delete(settled),
    });
    if (handle) handles.set(key, handle);
  },
  removePhoto: (key) => {
    handles.get(key)?.cancel();
    handles.delete(key);
    set((state) => ({ photos: state.photos.filter((photo) => photo.key !== key) }));
  },
}));
