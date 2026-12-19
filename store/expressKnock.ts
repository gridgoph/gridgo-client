import { create } from "zustand";

import * as api from "@/lib/api";
import { knockFailure, type KnockRecord } from "@/lib/knock";
import { claimMapSend, expressFlow, knockDraftBody, releaseMapSend, useExpress } from "@/store/express";

/**
 * Knocks sent from "Who prints it?" (gridgo-api#583, piece C1), per shop,
 * for one Express flow. Not persisted: GRIDGO's closed card carries the
 * knock's state again on the next map read (piece S7), so a reopened app
 * reads it from there rather than from a copy on the phone.
 *
 * Nothing here polls. A knock is read once on each answer notice and on focus
 * (`useKnockAnswers`); its counters run on the phone clock.
 */
type KnockError = { line: string; retry: boolean };

type KnockState = {
  /** The Express flow these records belong to; a new flow starts empty. */
  flow: number;
  records: Record<string, KnockRecord>;
  /** The shop a knock is being sent to, set before anything is awaited. */
  sending: string | null;
  errors: Record<string, KnockError>;
  /**
   * Shops GRIDGO refused a knock for, by the printer read they were refused
   * on: Knock stays hidden on that read and comes back when the map is read again.
   */
  hiddenOn: Record<string, unknown>;
  /** What the refusal that hid Knock said, by shop. */
  refusals: Record<string, string>;
  /** Orders a "can take it" answer already opened, so the screen moves once. */
  opened: Record<string, true>;
  /** "Open your request" tapped on a yes the card carries; the map opens it (`useKnockAnswers`). */
  requested: string | null;
  knock: (card: api.ExpressShop, printersRead: unknown) => Promise<void>;
  /** Reads this shop's knock once; `knockId` is the card's own (S7) when the phone sent none. */
  read: (supplierId: string, knockId?: string | null) => Promise<void>;
  markOpened: (orderId: string) => void;
  requestOpen: (orderId: string) => void;
  clearError: (supplierId: string) => void;
};

/** The records as they stand for the current flow. */
export function knockRecords(state: Pick<KnockState, "flow" | "records">): Record<string, KnockRecord> {
  return state.flow === expressFlow() ? state.records : EMPTY;
}

const EMPTY: Record<string, KnockRecord> = {};
const STILL_PREPARING = "Your files are still being prepared. Try again in a moment.";

function without<T>(rows: Record<string, T>, key: string): Record<string, T> {
  const next = { ...rows };
  delete next[key];
  return next;
}

/** One read per shop at a time: a burst of notices is one request. */
const reading = new Set<string>();

function current(set: (partial: Partial<KnockState>) => void, get: () => KnockState): void {
  const flow = expressFlow();
  if (get().flow !== flow) set({ flow, records: {}, errors: {}, hiddenOn: {}, refusals: {}, sending: null, requested: null });
}

export const useExpressKnock = create<KnockState>((set, get) => ({
  flow: expressFlow(),
  records: {},
  sending: null,
  errors: {},
  hiddenOn: {},
  refusals: {},
  opened: {},
  requested: null,

  knock: async (card, printersRead) => {
    current(set, get);
    // One knock per tap, even on a double tap: the second finds this set.
    if (get().sending) return;
    const supplierId = card.supplierId;
    const body = knockDraftBody(useExpress.getState(), card);
    if (!body) {
      set({ errors: { ...get().errors, [supplierId]: { line: STILL_PREPARING, retry: true } } });
      return;
    }
    // The map's one send: no priced pick or Ask while a knock is out.
    const flow = claimMapSend(supplierId);
    if (flow == null) return;
    set({ sending: supplierId, errors: without(get().errors, supplierId) });
    const mine = () => expressFlow() === flow && get().flow === flow;
    let cartId: string | null = null;
    try {
      const draft = await api.createExpressDraft(body);
      cartId = draft.cartId;
      const answer = await api.createExpressKnock({ cartId, supplierId });
      if (!mine()) return;
      set({ records: { ...get().records, [supplierId]: answer } });
    } catch (error) {
      // Only a definite refusal (a 4xx) means no knock was made, so only then
      // does its draft go. After a timeout, a dropped connection or a 5xx the
      // knock may exist and point at this draft: keep it, and read the map
      // again, whose card then carries the waiting knock (review F1).
      const refused = error instanceof api.ApiError && error.status >= 400 && error.status < 500;
      if (cartId && refused) void api.discardExpressDraft(cartId).catch(() => undefined);
      if (!mine()) return;
      const order = useExpress.getState();
      const failure = knockFailure(error, { product: order.prints[0]?.product, files: order.files });
      if (cartId && !refused) failure.reloadMap = true;
      const next: Partial<KnockState> = {};
      if (failure.limits) {
        const before = get().records[supplierId];
        next.records = { ...get().records, [supplierId]: { knock: before?.knock ?? null, ...failure.limits } };
      }
      if (failure.hide) {
        next.hiddenOn = { ...get().hiddenOn, [supplierId]: printersRead };
        if (failure.line) next.refusals = { ...get().refusals, [supplierId]: failure.line };
      } else if (failure.line) {
        next.errors = { ...get().errors, [supplierId]: { line: failure.line, retry: failure.retry } };
      }
      set(next);
      if (failure.reloadMap) void useExpress.getState().loadPrinters();
    } finally {
      if (get().sending === supplierId) set({ sending: null });
      releaseMapSend(flow);
    }
  },

  read: async (supplierId, knockId = null) => {
    current(set, get);
    const id = get().records[supplierId]?.knock?.id ?? knockId;
    if (!id || reading.has(id)) return;
    const flow = get().flow;
    reading.add(id);
    try {
      const answer = await api.readExpressKnock(id);
      if (get().flow !== flow || expressFlow() !== flow) return;
      // Only a real knock replaces what the card knows.
      if (!answer?.knock || typeof answer.knock !== "object") return;
      set({ records: { ...get().records, [supplierId]: answer } });
    } catch {
      // The card keeps what it last knew; the next notice or focus reads again.
    } finally {
      reading.delete(id);
    }
  },

  markOpened: (orderId) => set({ opened: { ...get().opened, [orderId]: true }, requested: null }),
  requestOpen: (orderId) => set({ requested: orderId }),

  clearError: (supplierId) => {
    if (get().errors[supplierId]) set({ errors: without(get().errors, supplierId) });
  },
}));
