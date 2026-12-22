import { formatPhp, type ApprovedAmounts, type Cart, type CartQuote } from "@/lib/api";
import { memberPerkChangedMessage, memberPerkOf } from "@/lib/memberships";
import { VOUCHER_PRICE_CHANGED, voucherPriceChanged } from "@/lib/vouchers";

/** The amounts of a quote a client agrees to; regular, Express and group quotes all carry them. */
type Amounts = Partial<
  Pick<
    CartQuote,
    | "clientItemSubtotalMinor"
    | "deliveryFeeMinor"
    | "pickupFeeMinor"
    | "totalMinor"
    | "downpaymentMinor"
    | "balanceMinor"
    | "organizationDiscountMinor"
    | "voucherDiscountMinor"
    | "memberPerkMinor"
  >
>;
/** Totals worked out for an API from before the basket quote leave the pick-up fee null. */
type AmountsLike = Omit<Amounts, "pickupFeeMinor"> & { pickupFeeMinor?: number | null };

const amountsOf = (quote: AmountsLike | null | undefined) =>
  [
    quote?.totalMinor ?? null,
    quote?.downpaymentMinor ?? null,
    quote?.balanceMinor ?? null,
    quote?.clientItemSubtotalMinor ?? null,
    quote?.deliveryFeeMinor ?? null,
    quote?.pickupFeeMinor ?? 0,
    quote?.organizationDiscountMinor ?? 0,
    quote?.voucherDiscountMinor ?? 0,
    quote?.memberPerkMinor ?? 0,
  ].join(",");

/** Whether anything with an amount, or the voucher behind it, moved between two of GRIDGO's quotes. */
export function quoteChanged(shown: CartQuote, fresh: CartQuote): boolean {
  return amountsOf(shown) !== amountsOf(fresh) || voucherPriceChanged(shown, fresh);
}

/**
 * What an approval of this basket covers: its version and every amount in it. A
 * shop's price change moves the amounts and not the version, and it needs a new
 * approval.
 */
export function reviewedBasket(cart: Pick<Cart, "version" | "clientQuote"> | null | undefined, totals: AmountsLike): string {
  return cart ? `${cart.version}|${amountsOf(cart.clientQuote ?? totals)}` : "";
}

/** Nothing was placed because an amount moved. Both totals are GRIDGO's own. */
export function totalChangedMessage(shown: AmountsLike | null | undefined, fresh: AmountsLike | null | undefined, paidByQr: boolean): string {
  if (fresh && memberPerkOf(fresh) !== memberPerkOf(shown)) return memberPerkChangedMessage(fresh, paidByQr);
  const from = shown?.totalMinor;
  const to = fresh?.totalMinor;
  if (from == null || to == null || from === to) return VOUCHER_PRICE_CHANGED;
  return `Your total changed from ${formatPhp(from)} to ${formatPhp(to)}. Your order was not placed. Check and approve the new total, then place it again.${
    paidByQr && to > from ? " Already paid? Message GRIDGO before you pay again." : ""
  }`;
}

/** GRIDGO's own refusal of an order that would no longer come to what the client approved. Nothing was written. */
export const CHECKOUT_TOTAL_CHANGED = "checkout_total_changed";

/** The amounts on screen, sent with the order. `later`: the client pays after a shop accepts, so nothing is said of now. */
export function approvedAmounts(shown: AmountsLike | null | undefined, how: { cash?: boolean; later?: boolean }): ApprovedAmounts {
  const total = shown?.totalMinor;
  if (total == null) return {};
  const now = how.later ? null : how.cash ? total : shown?.downpaymentMinor;
  return { expectedTotalMinor: total, ...(now == null ? {} : { expectedDueNowMinor: now }) };
}

/** A total that moved at Place order: what the client last saw, what replaced it, and how they pay. */
export type TotalMoved = { from: AmountsLike; to: AmountsLike; paidByQr: boolean };

/**
 * The line for a moved total, or a plain error as it stands. It names the total
 * on screen now, so a second change never leaves the first one's amount up.
 */
export function placeErrorLine(error: string | TotalMoved | null, shown: AmountsLike | null | undefined): string | null {
  if (!error || typeof error === "string") return error;
  // Until the screen has the new quote it still shows the old one.
  const now = shown && shown !== error.from ? shown : error.to;
  return amountsOf(now) === amountsOf(error.from) && now !== error.to ? null : totalChangedMessage(error.from, now, error.paidByQr);
}

/**
 * A receipt belongs to the amount on screen when it was added. GRIDGO records
 * the whole amount due against it, so one for less can't go with a higher total.
 */
export function receiptIsShort(sentMinor: number | null, dueMinor: number | null): boolean {
  return sentMinor != null && dueMinor != null && dueMinor > sentMinor;
}

/** Beside Place order while the receipt is short; the choices are with the payment. */
export const RECEIPT_SHORT = "Your receipt is for less than the new amount. Choose what to do below your payment.";

/** What the client sends GRIDGO when they already paid the old amount. */
export function receiptSupportMessage(sentMinor: number, dueMinor: number, reference: string): string {
  const ref = reference.trim();
  return `I paid ${formatPhp(sentMinor)} for the order in my basket, and the amount is now ${formatPhp(dueMinor)}.${ref ? ` My payment reference is ${ref}.` : ""} How do I settle the difference?`;
}
