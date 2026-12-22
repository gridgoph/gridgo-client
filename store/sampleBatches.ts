import { create } from "zustand";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { liveGeneration } from "@/lib/live";
import { useCart } from "@/store/cart";

/**
 * The client's sampled batches (gridgo-api#222), as GRIDGO last answered.
 *
 * In a store rather than screen state so a refusal the client must read
 * always re-renders, and so the list and a sample's own screen agree.
 * Belongs to the signed-in account: `reset` runs at the identity boundary in
 * `store/session.ts`. Never persisted.
 */
type SampleBatchesState = {
  generation: number;
  list: api.SampleBatch[] | null;
  listError: string | null;
  byId: Record<string, api.SampleBatch>;
  readError: Record<string, string | null>;
  /** The order and refusal belong to a single sample, even on a stacked screen. */
  actionId: string | null;
  busy: "approve" | "reject" | "cancel" | "order" | null;
  /** Why the last decision or batch order failed. */
  actionError: string | null;

  loadList: () => Promise<void>;
  /** `quantity` prices the batch at another size. */
  load: (id: string, quantity?: number) => Promise<void>;
  approve: (id: string, samplePhotoFileId: string) => Promise<boolean>;
  reject: (id: string, reason: string, next: "resample" | "cancel") => Promise<boolean>;
  cancel: (id: string) => Promise<boolean>;
  /** The batch in a new basket, or null when refused. */
  orderBatch: (id: string, pricing: api.SampleBatchPricing, quantity: number) => Promise<api.Cart | null>;
  clearActionError: () => void;
  reset: () => void;
};

function put(state: SampleBatchesState, batch: api.SampleBatch): Partial<SampleBatchesState> {
  return {
    byId: { ...state.byId, [batch.id]: batch },
    list: state.list ? state.list.map((row) => (row.id === batch.id ? batch : row)) : state.list,
  };
}

export const useSampleBatches = create<SampleBatchesState>((set, get) => {
  let sequence = 0;
  let listRead = 0;
  const reads = new Map<string, number>();

  function sameSession() {
    const generation = get().generation;
    const owner = liveGeneration();
    return () => get().generation === generation && owner === liveGeneration();
  }

  /** One decision at a time; a refusal re-reads the draft so the screen shows where it stands. */
  const act = async (
    id: string,
    busy: NonNullable<SampleBatchesState["busy"]>,
    work: () => Promise<api.SampleBatch>,
    fallback: string,
  ): Promise<boolean> => {
    if (get().busy) return false;
    const active = sameSession();
    set({ busy, actionId: id, actionError: null });
    try {
      const batch = await work();
      if (!active()) return false;
      // A decision invalidates reads that started before it landed.
      reads.set(id, ++sequence);
      set((state) => ({ ...put(state, batch), readError: { ...state.readError, [id]: null } }));
      return true;
    } catch (error) {
      if (!active()) return false;
      set({ actionError: userFacingError(error, fallback) });
      void get().load(id);
      return false;
    } finally {
      if (active()) set({ busy: null });
    }
  };

  return {
    generation: 0,
    actionId: null,
    list: null,
    listError: null,
    byId: {},
    readError: {},
    busy: null,
    actionError: null,

    loadList: async () => {
      const active = sameSession();
      const ticket = ++sequence;
      listRead = ticket;
      try {
        const rows = await api.listSampleBatches();
        if (!active() || ticket !== listRead) return;
        set((state) => {
          const byId = { ...state.byId };
          const list = rows.map((row) => {
            const previous = state.byId[row.id];
            if (previous && (previous.version > row.version || (reads.get(row.id) ?? 0) > ticket)) {
              return previous;
            }
            // Only the figures are specific to the quantity preview. A hold
            // can expire without a draft version change.
            const preview = previous?.heldPrice ?? previous?.currentPrice;
            byId[row.id] = previous && preview && preview.quantity !== row.batch.quantity && previous.version === row.version
              ? { ...row, heldPrice: previous.heldPrice, currentPrice: row.currentPrice ? previous.currentPrice : null }
              : row;
            return row;
          });
          return { list, listError: null, byId };
        });
      } catch (error) {
        if (!active() || ticket !== listRead) return;
        set({ listError: userFacingError(error, "GRIDGO could not read your samples.") });
      }
    },

    load: async (id, quantity) => {
      const active = sameSession();
      const ticket = ++sequence;
      reads.set(id, ticket);
      try {
        const batch = await api.getSampleBatch(id, quantity);
        if (!active() || reads.get(id) !== ticket || get().byId[id]?.version > batch.version) return;
        set((state) => ({ ...put(state, batch), readError: { ...state.readError, [id]: null } }));
      } catch (error) {
        if (!active() || reads.get(id) !== ticket) return;
        const unavailable = error instanceof api.ApiError && (error.status === 403 || error.status === 404);
        // A link that no longer belongs here must not expose the cached decision.
        if (unavailable) listRead = ++sequence;
        set((state) => {
          const readError = { ...state.readError, [id]: userFacingError(error, "GRIDGO could not read this sample.") };
          if (!unavailable) return { readError };
          const byId = { ...state.byId };
          delete byId[id];
          return { byId, readError, list: state.list?.filter((row) => row.id !== id) ?? null };
        });
      }
    },

    approve: (id, samplePhotoFileId) =>
      act(id, "approve", () => api.approveSampleBatch(id, { samplePhotoFileId }), "GRIDGO could not approve the sample. Try again."),

    reject: (id, reason, next) =>
      act(id, "reject", () => api.rejectSampleBatch(id, { reason, next }), "GRIDGO could not send your answer. Try again."),

    cancel: async (id) => {
      const active = sameSession();
      const cancelled = await act(id, "cancel", () => api.cancelSampleBatch(id), "GRIDGO could not cancel the batch. Try again.");
      // A batch already ordered into the basket leaves it with the cancel, so
      // the badge and checkout stop offering what the client just cancelled.
      if (cancelled && active()) await dropBatchLines(id, active);
      return cancelled && active();
    },

    orderBatch: async (id, pricing, quantity) => {
      if (get().busy) return null;
      const active = sameSession();
      set({ busy: "order", actionId: id, actionError: null });
      try {
        const cart = await api.createSampleBatchCart(id, { pricing, quantity });
        return active() ? cart : null;
      } catch (error) {
        if (!active()) return null;
        set({ actionError: userFacingError(error, "GRIDGO could not start the batch order. Try again.") });
        // An ended hold or another refusal changes what the screen offers.
        void get().load(id, quantity);
        return null;
      } finally {
        if (active()) set({ busy: null });
      }
    },

    clearActionError: () => set({ actionError: null }),

    reset: () => {
      reads.clear();
      set((state) => ({
        generation: state.generation + 1, list: null, listError: null, byId: {}, readError: {},
        busy: null, actionId: null, actionError: null,
      }));
    },
  };
});

/** Take a cancelled batch's lines out of the basket; a failure re-reads it instead. */
async function dropBatchLines(batchId: string, active: () => boolean): Promise<void> {
  const cart = useCart.getState();
  const lines = (cart.cart?.lines ?? []).filter((line) => line.sampleBatch?.draftId === batchId).map((line) => line.id);
  if (!lines.length) return;
  try {
    await cart.removeLines(lines);
  } catch {
    if (active()) await useCart.getState().load();
  }
}
