/*
  Starting an Express payment (gridgo-api#570, `docs/EXPRESS_API.md#lowering-the-price`).

  A shop may lower the price until the client starts paying. A bank or wallet
  transfer can be made before its receipt arrives, so the client starts paying
  when the QR is shown: `POST /orders/:id/express/pay/start` holds the amount
  due from then on, in both directions, and its answer is the amount to pay.
  Every payment then sends that amount back as `expectedAmountMinor`, so a
  receipt is never filed against an amount the client was not shown.

  Only reading and wording lives here; `store/expressPayStart.ts` makes the
  call once per order and the Pay panels draw it.
*/

import { ApiError, formatPhp, type Order } from "@/lib/api";
import { receiptRefusal } from "@/lib/expressResend";

/** The amount GRIDGO already holds for this order's payment, or null when none is held. */
export function heldAmountMinor(order: Pick<Order, "expressOrder"> | null | undefined): number | null {
  const amount = order?.expressOrder?.payment?.start?.amountMinor;
  return typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

/** "The shop changed the price to ₱29.00." — said before the client pays a different amount. */
export function priceChangedLine(amountMinor: number): string {
  return `The shop changed the price to ${formatPhp(amountMinor)}.`;
}

export type PayStartFailure =
  /** A GRIDGO without the route: pay as before, with the amount the order shows. */
  | { kind: "legacy" }
  /** GRIDGO refused: its reason, and the order is read again. */
  | { kind: "refused"; code: string; line: string }
  /** No answer (offline, a 5xx): nothing is shown to pay until it is tried again. */
  | { kind: "failed" };

function codeOf(error: ApiError): string | null {
  const body = error.body as { error?: unknown } | null;
  return body && typeof body === "object" && typeof body.error === "string" ? body.error : null;
}

/**
 * What a failed `pay/start` means for the Pay panel. Only the one answer an
 * older GRIDGO is known to give — its JSON route `404 not_found` — pays as
 * before. A blank or HTML page, a gateway's 404, a 405 or anything else may
 * come from a GRIDGO that holds prices, so it is a failure to try again, and
 * no QR is shown.
 */
export function payStartFailure(error: unknown): PayStartFailure {
  if (!(error instanceof ApiError) || error.status >= 500) return { kind: "failed" };
  const code = codeOf(error);
  if (error.status === 404 && code === "not_found") return { kind: "legacy" };
  if (!code || error.status === 405) return { kind: "failed" };
  return { kind: "refused", code, line: payStartRefusalLine(code) };
}

/** GRIDGO's held amount from a `pay/start` answer, only when the answer is this order's and whole. */
export function startedAmountMinor(result: unknown, orderId: string): number | null {
  if (!result || typeof result !== "object") return null;
  const row = result as { orderId?: unknown; paymentStart?: { amountMinor?: unknown } | null };
  const amount = row.paymentStart?.amountMinor;
  return row.orderId === orderId && typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

/** Said under the changed price once a QR for the earlier amount was on screen. */
export function alreadyPaidLine(shownMinor: number): string {
  return `Already paid ${formatPhp(shownMinor)}? Do not pay again. Message GRIDGO and keep your receipt.`;
}

/**
 * A receipt GRIDGO flagged for a different amount (`reason: "amount_mismatch"`):
 * what is checked, and not to pay twice. Null for any other review.
 */
export function mismatchReviewLine(
  review: { reason?: string | null; expectedAmountMinor?: number | null; payableAmountMinor?: number | null } | null | undefined,
): string | null {
  if (review?.reason !== "amount_mismatch") return null;
  const sent = typeof review.expectedAmountMinor === "number" ? ` (${formatPhp(review.expectedAmountMinor)})` : "";
  const due = typeof review.payableAmountMinor === "number" ? ` (${formatPhp(review.payableAmountMinor)})` : "";
  return `GRIDGO is checking a difference between your receipt${sent} and the amount due${due}. Wait for GRIDGO and do not pay again.`;
}

/** The saved amounts could not be read from the phone: nothing is paid until they are. */
export const SAVED_PAY_READ_FAILED = "Your payment details on this phone did not load. Try again before you pay.";

/** A receipt in the draft with no amount of its own: added again, it is bound to this amount. */
export function addReceiptAgainLine(amountMinor: number): string {
  return `Add your receipt again so GRIDGO knows it is for ${formatPhp(amountMinor)}.`;
}

/** Asked before Cash once a QR was on screen: the transfer may already be made. */
export const CASH_AFTER_QR = {
  question: "Already sent the transfer?",
  body: "Send your receipt instead. Choose cash only if you have not paid.",
  send: "Send my receipt",
  cash: "Pay cash instead",
};

/** GRIDGO's refusal to start a payment, in plain words; the order is read again under it. */
export function payStartRefusalLine(code: string | null): string {
  switch (code) {
    case "express_payment_expired":
      return receiptRefusal(code, true).line;
    case "express_payment_not_due":
      return "This order is no longer waiting for payment. Here is where it stands now.";
    default:
      return "GRIDGO could not start your payment. Here is where your order stands now.";
  }
}

export const PAY_START_FAILED = "Could not reach GRIDGO to start your payment. Check your connection and try again.";
export const PAY_STARTING = "Getting your amount to pay";
