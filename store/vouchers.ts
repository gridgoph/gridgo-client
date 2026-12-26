import { create } from "zustand";

import * as api from "@/lib/api";
import {
  clockOffsetMs,
  codeAdded,
  codeShapeProblem,
  lockedUntilOf,
  normalizeCode,
  voucherErrorMessage,
  voucherLabel,
  voucherDiscountOf,
  type CodeOutcome,
} from "@/lib/vouchers";
import { quoteChanged } from "@/lib/totalChanged";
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

export type CartVoucherChoice = { code: string } | { voucherId: string } | null;

type CartVoucherChange = {
  cartId: string;
  choice: CartVoucherChoice;
  /** The same checkout is still showing this order. */
  current: () => boolean;
  /** Told just before the change goes to GRIDGO: it may land even if its answer never does. */
  sending?: (voucherId: string | null) => void;
  /** Only called with the server's updated price for this exact cart. */
  adopt: (cart: api.Cart, voucherId: string | null) => void;
};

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
  /** Includes the claim, reservation or removal, and any recovery read. */
  changingCartId: string | null;
  changeCartVoucher: (input: CartVoucherChange) => Promise<boolean>;
  /** A write may have reached GRIDGO even when its response did not. */
  unconfirmedCarts: string[];
  needsPriceCheck: (cartId: string, quote?: api.ExpressQuote | null) => boolean;
  verifyExpressPrice: (cartId: string, quote: api.ExpressQuote) => Promise<"same" | "unavailable" | api.CartQuote>;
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
  changingCartId: null,
  unconfirmedCarts: [],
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

  changeCartVoucher: async ({ cartId, choice, current, sending, adopt }) => {
    if (!cartId || !current() || get().changingCartId || get().codeBusy) return false;
    const mine = generation;
    const live = () => mine === generation && current();
    set({ changingCartId: cartId, codeNotice: null });
    let sent = false;
    let uncertain = false;
    try {
      let voucherId = choice && "voucherId" in choice ? choice.voucherId : null;
      let success: CodeNotice | null = null;
      if (choice && "code" in choice) {
        const claim = await get().addCode(choice.code, cartId);
        if (!live() || !claim.ok || !claim.usable) return false;
        voucherId = claim.voucher.id;
        success = { ok: true, text: `${voucherLabel(claim.voucher)} applied.` };
        set({ codeNotice: null });
      }

      let result: api.CartVoucherResult;
      try {
        sent = true;
        sending?.(voucherId);
        result = voucherId
          ? await api.applyCartVoucher(cartId, { voucherId })
          : await api.removeCartVoucher(cartId);
      } catch (error) {
        if (!live() || (error instanceof api.ApiError && error.status >= 400 && error.status < 500)) throw error;
        // A lost reply is ambiguous. Read the same cart once, never replay a
        // reservation or removal on a replacement basket.
        uncertain = true;
        result = await api.getCartVoucher(cartId);
      }
      if (!live()) return false;
      const { cart, serverTime } = result;
      if (cart.id !== cartId || !cart.clientQuote || (cart.clientQuote.voucher?.id ?? null) !== voucherId) {
        uncertain = true;
        get().setCodeNotice({ ok: false, text: "Check the current total and try again." }, cartId);
        return false;
      }
      uncertain = false;
      get().adoptClock(serverTime);
      get().markRemoved(cartId, !voucherId);
      get().setCodeNotice(success, cartId);
      adopt(cart, voucherId);
      return true;
    } catch (error) {
      if (live()) get().setCodeNotice({
        ok: false,
        text: voucherErrorMessage(error, userFacingError(error, "Couldn’t update the voucher. Try again.")),
      }, cartId);
      return false;
    } finally {
      if (mine === generation) {
        set((state) => ({
          changingCartId: null,
          unconfirmedCarts: uncertain ? [...new Set([...state.unconfirmedCarts, cartId])] : state.unconfirmedCarts,
        }));
        if (sent) void get().load();
      }
    }
  },

  needsPriceCheck: (cartId, quote) => voucherDiscountOf(quote) > 0 || get().unconfirmedCarts.includes(cartId),

  verifyExpressPrice: async (cartId, quote) => {
    const mine = generation;
    try {
      if (!get().needsPriceCheck(cartId, quote)) {
        // No voucher: a shop's price change still moves the total.
        const cart = await api.getCart(cartId, { fresh: true });
        // Already an order: it has no quote, and checkout's own answer finds it.
        if (cart.state === "checked_out") return "same";
        if (mine !== generation || !cart.clientQuote) return "unavailable";
        // No price any more: the shop closed or stopped printing this. Said the way checkout says it.
        if (cart.clientQuote.totalMinor == null && quote.totalMinor != null) {
          throw new api.ApiError(409, { error: "express_shop_unavailable" });
        }
        return quoteChanged(quote as api.CartQuote, cart.clientQuote) ? cart.clientQuote : "same";
      }
      const { cart, serverTime } = await api.getCartVoucher(cartId, { fresh: true });
      if (mine !== generation || cart.id !== cartId || cart.clientQuote?.totalMinor == null) return "unavailable";
      get().adoptClock(serverTime);
      if (!quoteChanged(quote as api.CartQuote, cart.clientQuote)) return "same";
      void get().load();
      return cart.clientQuote;
    } catch (error) {
      // Preserve checkout's own reconciliation for an already-placed order.
      if (error instanceof api.ApiError && error.status === 409 && ["cart_checked_out", "express_shop_unavailable"].includes(String((error.body as { error?: unknown } | null)?.error))) throw error;
      return "unavailable";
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
      changingCartId: null,
      unconfirmedCarts: [],
      removedCarts: [],
    });
  },
}));
