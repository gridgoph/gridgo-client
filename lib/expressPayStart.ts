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

/** What a failed `pay/start` means for the Pay panel. */
export function payStartFailure(error: unknown): PayStartFailure {
  if (!(error instanceof ApiError) || error.status >= 500) return { kind: "failed" };
  const code = codeOf(error);
  // An older GRIDGO has no such route: its generic 404 (or a method refusal), never an order's own 404.
  if (error.status === 405 || (error.status === 404 && (code == null || code === "not_found"))) return { kind: "legacy" };
  return { kind: "refused", code: code ?? `http_${error.status}`, line: payStartRefusalLine(code) };
}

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
