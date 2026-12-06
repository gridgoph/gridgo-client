/**
 * A rejected Express QR receipt, and whether GRIDGO takes a new one
 * (gridgo-api#573, `src/express-accept-first.js` `pay()`).
 *
 * Two ways Operations can reject an accept-first receipt:
 *
 * - **released**: the receipt was under the instant limit, so the shop was
 *   already printing. The order keeps its state, the payment goes back to
 *   `not_submitted` and `payment.release.receiptRejected` records the
 *   rejection. A new receipt is taken through Express Pay, with no time limit,
 *   while the order is still open for handover. Handover waits until
 *   Operations confirms it.
 * - **checked**: GRIDGO was checking the receipt and the shop held its slot.
 *   The order goes back to `awaiting_initial_payment` with a new five-minute
 *   `payBy`, and the ordinary Pay panel takes the new receipt.
 *
 * The server decides each of these. This module only reads them.
 */

import type { Order } from "@/lib/api";
import { serverClockKnown } from "@/lib/serverClock";

/** gridgo-api's `RESUBMIT_STATES`: released work not yet handed over. */
const RESEND_STATES = ["payment_authorized", "production", "supplier_self_qc", "ready_for_dispatch", "awaiting_collection"];

export type ReceiptRejection = {
  mode: "released" | "checked";
  /**
   * send: GRIDGO takes a new receipt now. checking: the new receipt is with
   * GRIDGO. closed: the order closed before a new receipt was confirmed.
   * expired: the time to send one ran out.
   */
  status: "send" | "checking" | "closed" | "expired";
  /** What Operations wrote, if anything. */
  reason: string | null;
  /** The deadline for a new receipt, only when GRIDGO sets one (checked). */
  payBy: string | null;
  /** A receipt sent after the order closed is waiting for Operations to reconcile. */
  lateReceiptSent: boolean;
  cancelled: boolean;
};

type RejectionOrder = Pick<Order, "state" | "expressOrder"> & Partial<Pick<Order, "payments">>;

function clean(text: string | null | undefined): string | null {
  const trimmed = typeof text === "string" ? text.trim() : "";
  return trimmed || null;
}

/** The rejection on an accept-first Express order, or null when there is none to act on. */
export function receiptRejection(
  order: RejectionOrder,
  now: number,
  clockKnown: boolean = serverClockKnown(),
): ReceiptRejection | null {
  const express = order.expressOrder;
  if (express?.acceptFlow !== 2 || !express.payment) return null;
  const payment = express.payment;
  const initial = order.payments?.initial ?? null;
  const cancelled = order.state === "cancelled";
  const rejected = payment.release?.receiptRejected ?? null;
  if (rejected?.at) {
    const reason = clean(rejected.reason) ?? clean(initial?.rejectionReason);
    const base = { mode: "released" as const, reason, payBy: null, lateReceiptSent: Boolean(payment.lateReceipt), cancelled };
    if (payment.lateReceipt) return { ...base, status: "closed" };
    if (payment.status === "pending_confirmation") return { ...base, status: "checking" };
    if (payment.status !== "not_submitted") return null;
    return { ...base, status: RESEND_STATES.includes(order.state) ? "send" : "closed" };
  }
  // Checked: the rejection is on the installment, and the order waits for payment again.
  if (payment.release || !initial?.rejectedAt || payment.status !== "not_submitted") return null;
  const reason = clean(initial.rejectionReason);
  const base = { mode: "checked" as const, reason, lateReceiptSent: false, cancelled };
  if (cancelled && (express.events ?? []).some((event) => event.state === "payment_expired")) {
    return { ...base, status: "expired", payBy: null };
  }
  if (order.state !== "awaiting_initial_payment") return null;
  const payBy = express.payBy ?? payment.options?.payBy ?? null;
  // Only GRIDGO's own time closes the window; an unknown clock leaves it to GRIDGO's cancel.
  if (clockKnown && payBy && Date.parse(payBy) <= now) return { ...base, status: "expired", payBy };
  return { ...base, status: "send", payBy };
}

/** The first line of every rejection: what happened, in plain words. */
export const RECEIPT_NOT_CONFIRMED = "GRIDGO could not confirm your payment.";

/** The reason Operations gave, or a plain line when it gave none. */
export function rejectionReasonLine(rejection: Pick<ReceiptRejection, "reason">): string {
  return rejection.reason ? `Reason: ${rejection.reason}` : "Operations did not give a reason. Check the amount and reference, then send it again.";
}

/** What happens to the order meanwhile. */
export function resendWaitLine(order: Pick<Order, "fulfillmentMode">): string {
  return order.fulfillmentMode === "delivery"
    ? "The shop keeps printing. GRIDGO sends it out once your payment is confirmed."
    : "The shop keeps printing. You can pick it up once GRIDGO confirms your payment.";
}

/** When GRIDGO no longer takes a receipt on this order: what happened and what is next. */
export function resendClosedWords(rejection: ReceiptRejection): { title: string; line: string } {
  if (rejection.lateReceiptSent) {
    return {
      title: "GRIDGO is checking your receipt",
      line: "This order closed before your payment was confirmed. Operations checks the receipt you sent by hand and contacts you.",
    };
  }
  if (rejection.status === "expired") {
    return {
      title: "Time to send a receipt ran out",
      line: "This request is closed and the shop let your slot go. If money already left your account, message GRIDGO with your receipt.",
    };
  }
  return {
    title: "Payment not confirmed",
    line: rejection.cancelled
      ? "This order was cancelled before GRIDGO could confirm a payment. If money left your account, message GRIDGO with your receipt."
      : "This order is closed, so it no longer takes a new receipt here. Message GRIDGO with your receipt and Operations sorts it out.",
  };
}

/** Express Pay's refusals of a new receipt, in plain words. */
export function resendErrorLine(code: string | null): string | null {
  switch (code) {
    case "express_payment_not_due":
    case "express_late_receipt_pending":
      return "GRIDGO is not taking a new receipt on this order right now. Here is where it stands.";
    case "payment_reference_required":
      return "Add the reference number from your receipt.";
    case "payment_proof_already_used":
      return "That receipt was already used on another order.";
    case "payment_reference_already_used":
      return "That reference was already used on another order.";
    case "file_not_ready":
      return "Your receipt is still uploading. Try again in a moment.";
    case "file_not_found":
    case "payment_proof_invalid":
      return "Add the receipt again, then send it.";
    default:
      return null;
  }
}

/** Refusals that mean the order moved on: read it again. */
export function resendNeedsRead(code: string | null): boolean {
  return code === "express_payment_not_due" || code === "express_late_receipt_pending" || code === "express_payment_expired";
}
