import { create } from "zustand";

import * as api from "@/lib/api";
import {
  clockOffsetMs,
  codeAdded,
  codeShapeProblem,
  lockedUntilOf,
  normalizeCode,
  voucherErrorMessage,
  type CodeOutcome,
} from "@/lib/vouchers";
import { userFacingError } from "@/lib/copy";
import { effectiveOffsetMs } from "@/lib/serverClock";

/**
 * The voucher wallet as GRIDGO last answered it (gridgo-api#204).
 *
 * Never persisted: expiry is computed by GRIDGO on every read and a held
 * voucher can be released at any moment, so a copy from yesterday is a lie.
 * It is read on Account, on the wallet, at checkout, after every change, and
 * whenever the app comes back to the foreground. The countdown runs on GRIDGO's
 * clock (`offsetMs`), not the phone's.
 */
type CodeNotice = { ok: boolean; text: string };

type VouchersState = {
  list: api.VoucherList | null;
  /** GRIDGO's clock minus the phone's, from the last read. */
  offsetMs: number;
  loading: boolean;
  error: string | null;
  /** Code entry is locked until then after five codes that did not work. */
  lockedUntil: string | null;
  /** What the last code entry came to, said under the field until the next one. */
  codeNotice: (CodeNotice & { cartId: string | null }) | null;
  /** A code is with GRIDGO now. */
  codeBusy: boolean;
  setCodeNotice: (notice: CodeNotice | null, cartId?: string | null) => void;
  /** Baskets the client took a voucher off this session (GRIDGO stops picking one). */
  removedCarts: string[];
  load: () => Promise<void>;
  /** Claims a code into the wallet. Never throws. */
  addCode: (code: string, cartId?: string | null) => Promise<CodeOutcome>;
  /** Stores a quote or wallet answer's clock. */
  adoptClock: (serverTime: string | null | undefined) => void;
  markRemoved: (cartId: string, removed: boolean) => void;
  reset: () => void;
};

let generation = 0;
let latestRead = 0;

export const useVouchers = create<VouchersState>()((set, get) => ({
  list: null,
  offsetMs: 0,
  loading: false,
  error: null,
  lockedUntil: null,
  codeNotice: null,
  codeBusy: false,
  removedCarts: [],

  setCodeNotice: (notice, cartId = null) => set({ codeNotice: notice ? { ...notice, cartId } : null }),

  load: async () => {
    const mine = ++latestRead;
    set({ loading: true });
    try {
      const list = await api.listVouchers("all");
      if (mine !== latestRead) return;
      set({ list, offsetMs: clockOffsetMs(list.serverTime), loading: false, error: null });
    } catch (error) {
      if (mine !== latestRead) return;
      set({
        loading: false,
        error: userFacingError(error, "Check your connection and try again."),
      });
    }
  },

  addCode: async (raw, cartId = null) => {
    const { codeBusy, lockedUntil, offsetMs } = get();
    if (codeBusy || (lockedUntil && Date.parse(lockedUntil) > Date.now() + effectiveOffsetMs(offsetMs))) {
      return { ok: false, message: "", lockedUntil };
    }
    const shape = codeShapeProblem(raw);
    if (shape) {
      set({ lockedUntil: null, codeNotice: { cartId, ok: false, text: shape } });
      return { ok: false, message: shape, lockedUntil: null };
    }
    const mine = generation;
    set({ codeBusy: true, lockedUntil: null, codeNotice: null });
    try {
      const result = await api.addVoucherCode(normalizeCode(raw));
      if (mine !== generation) return { ok: false, message: "", lockedUntil: null };
      const outcome = codeAdded(result, Date.now() + effectiveOffsetMs(get().offsetMs));
      set({ lockedUntil: null, codeBusy: false, codeNotice: { cartId, ok: outcome.ok && outcome.usable, text: outcome.message } });
      void get().load();
      return outcome;
    } catch (error) {
      if (mine !== generation) return { ok: false, message: "", lockedUntil: null };
      const lockedUntil = lockedUntilOf(error);
      const message = voucherErrorMessage(
        error,
        userFacingError(error, "GRIDGO could not check that code. Try again in a moment."),
      );
      // The field renders the lock directly from retryAt, so it disappears on time.
      set({ lockedUntil, codeBusy: false, codeNotice: lockedUntil ? null : { cartId, ok: false, text: message } });
      return { ok: false, lockedUntil, message };
    }
  },

  adoptClock: (serverTime) => {
    if (serverTime) set({ offsetMs: clockOffsetMs(serverTime) });
  },

  markRemoved: (cartId, removed) =>
    set((state) => ({
      removedCarts: removed
        ? [...new Set([...state.removedCarts, cartId])]
        : state.removedCarts.filter((id) => id !== cartId),
    })),

  reset: () => {
    generation++;
    latestRead++;
    set({
      list: null,
      offsetMs: 0,
      loading: false,
      error: null,
      lockedUntil: null,
      codeNotice: null,
      codeBusy: false,
      removedCarts: [],
    });
  },
}));
