import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { voucher } from "@/test/voucherFixtures";
import { seedWhoPrints, printerCard } from "@/test/whoPrintsFixtures";

/**
 * GRIDGO's voucher rules for Express drafts, as gridgo-api keeps them
 * (`src/vouchers.js` and the cart routes): a voucher applied to one draft is
 * held there, is refused on any other, is not GRIDGO's own pick elsewhere, and
 * is let go when its draft is discarded. A placed or paid cart is not a draft.
 */
export const ADDED = voucher({ id: "vch_added", valueMinor: 1500 });
/** Another voucher the client can add. */
export const SECOND = voucher({ id: "vch_second", valueMinor: 1500 });
const PRICE_MINOR = 6900;

type FakeCart = { state: "draft" | "discarded" | "checked_out"; choice: string | null; removed: boolean };

export function expressVoucherServer() {
  const carts: Record<string, FakeCart> = {};
  const calls: string[] = [];
  /** What the wallet holds that GRIDGO may use: empty it to make the voucher used or expired. */
  const wallet = new Set<string>();
  const heldBy = new Map<string, string>();
  const server = { carts, calls, wallet, heldBy, notBetter: false };
  const refuse = (error: string) => { throw new api.ApiError(409, { error }); };
  const draftOf = (cartId: string) => {
    const cart = carts[cartId];
    if (cart.state === "discarded") refuse("cart_discarded");
    if (cart.state !== "draft") refuse("cart_checked_out");
    return cart;
  };
  const free = (id: string, cartId: string) => wallet.has(id) && (heldBy.get(id) ?? cartId) === cartId;
  const letGo = (cartId: string) => { for (const [id, cart] of heldBy) if (cart === cartId) heldBy.delete(id); };
  const quote = (cartId: string) => {
    const { choice, removed } = carts[cartId];
    const picked = removed || server.notBetter ? null : choice ?? [...wallet].find((id) => free(id, cartId)) ?? null;
    const on = picked && free(picked, cartId) ? { ...ADDED, id: picked } : null;
    const off = on ? ADDED.valueMinor : 0;
    return { clientItemSubtotalMinor: PRICE_MINOR, totalMinor: PRICE_MINOR - off, voucherDiscountMinor: off, voucher: on, downpaymentMinor: PRICE_MINOR - off, downpaymentPercent: 100, balanceMinor: 0 };
  };
  const answer = (cartId: string) =>
    ({ cart: { id: cartId, state: carts[cartId].state, clientQuote: quote(cartId) }, serverTime: new Date().toISOString() }) as unknown as api.CartVoucherResult;

  jest.mocked(api.createExpressDraft).mockImplementation(async () => {
    const cartId = `cart_${Object.keys(carts).length + 1}`;
    carts[cartId] = { state: "draft", choice: null, removed: false };
    calls.push(`create ${cartId}`);
    return { cartId, confirmation: `conf_${cartId}`, shop: printerCard(), acceptFirst: true, paymentTiming: "after_acceptance", quote: quote(cartId) } as unknown as api.ExpressDraft;
  });
  jest.mocked(api.applyCartVoucher).mockImplementation(async (cartId, input) => {
    const id = "voucherId" in input ? input.voucherId : ADDED.id;
    calls.push(`apply ${cartId}`);
    const cart = draftOf(cartId);
    if (!free(id, cartId)) refuse("voucher_unavailable");
    if (server.notBetter) refuse("voucher_not_better_than_organization");
    letGo(cartId);
    Object.assign(cart, { choice: id, removed: false });
    heldBy.set(id, cartId);
    return answer(cartId);
  });
  jest.mocked(api.removeCartVoucher).mockImplementation(async (cartId) => {
    calls.push(`remove ${cartId}`);
    Object.assign(draftOf(cartId), { choice: null, removed: true });
    letGo(cartId);
    return answer(cartId);
  });
  jest.mocked(api.discardExpressDraft).mockImplementation(async (cartId) => {
    calls.push(`discard ${cartId}`);
    if (carts[cartId].state === "discarded") return;
    draftOf(cartId).state = "discarded";
    letGo(cartId);
  });
  jest.mocked(api.getCartVoucher).mockImplementation(async (cartId) => { calls.push(`read ${cartId}`); return answer(cartId); });
  jest.mocked(api.listVouchers).mockResolvedValue({ vouchers: [], serverTime: new Date().toISOString() });
  return server;
}

export type ExpressVoucherServer = ReturnType<typeof expressVoucherServer>;

/** Held drafts outlive a reset on purpose, so a test lets go of its own before the next one. */
export function forgetVoucherHolds(server: ExpressVoucherServer) {
  for (const cartId of Object.keys(server.carts)) useExpress.getState().settleExpressCheckout(cartId, "placed");
  useExpress.getState().reset();
}

/** The draft on screen: its cart, total and voucher, once it is priced. */
export function shownDraft() {
  const { draft } = useExpress.getState();
  if (draft.status !== "ready") return draft.status;
  return { cartId: draft.draft.cartId, totalMinor: draft.draft.quote?.totalMinor, voucherId: draft.draft.quote?.voucher?.id ?? null };
}

/** Express with one shop picked, its first draft priced at ₱69. */
export async function openPricedExpress() {
  seedWhoPrints({ supplierId: "shop_1", chosenShop: printerCard() });
  await useExpress.getState().refreshDraft();
}

export function setCopies(copies: number) {
  useExpress.getState().changePrint("file_1", { copies });
}
