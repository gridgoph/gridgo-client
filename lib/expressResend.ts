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
 *   `payBy`, and the ordinary Pay panel takes the new receipt, QR only.
 *
 * The server decides each of these. This module only reads what the client
 * can see: the shop's acceptance is not in the client's projection, so a
 * refusal from Express Pay is always read back from the order, never guessed.
 */

import type { Order } from "@/lib/api";
import { serverClockKnown } from "@/lib/serverClock";

/** gridgo-api's `RESUBMIT_STATES`: released work not yet handed over. */
const RESEND_STATES = ["payment_authorized", "production", "supplier_self_qc", "ready_for_dispatch", "awaiting_collection"];

export type ReceiptRejection = {
  mode: "released" | "checked";
  /**
   * send: GRIDGO takes a new receipt now. checking: the new receipt is with
   * GRIDGO. closed: the order closed before a new receipt was confirmed, or a
   * receipt is already kept for Operations. unavailable: the payment does not
   * match the rejection GRIDGO recorded, so Express Pay would refuse a new
   * receipt. expired: the time to send one ran out.
   */
  status: "send" | "checking" | "closed" | "unavailable" | "expired";
  /** What Operations wrote, if anything. */
  reason: string | null;
  /** When GRIDGO rejected it: a new receipt answers this rejection and no other. */
  rejectedAt: string | null;
  /** The deadline for a new receipt, only when GRIDGO sets one (checked). */
  payBy: string | null;
  /** A receipt is already kept for Operations to reconcile by hand (`payment.lateReceipt`). */
  lateReceiptSent: boolean;
  /** GRIDGO cancelled the order: said only from the order's own state. */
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
  const lateReceiptSent = Boolean(payment.lateReceipt);
  const rejected = payment.release?.receiptRejected ?? null;
  if (rejected?.at) {
    const reason = clean(rejected.reason) ?? clean(initial?.rejectionReason);
    const base = { mode: "released" as const, reason, rejectedAt: rejected.at, payBy: null, lateReceiptSent, cancelled };
    if (lateReceiptSent) return { ...base, status: "closed" };
    if (payment.status === "pending_confirmation") return { ...base, status: "checking" };
    if (payment.status !== "not_submitted") return null;
    if (!RESEND_STATES.includes(order.state)) return { ...base, status: "closed" };
    // Express Pay matches the installment's rejection to the release's, to the timestamp.
    if (initial?.rejectedAt && initial.rejectedAt !== rejected.at) return { ...base, status: "unavailable" };
    return { ...base, status: "send" };
  }
  // Checked: the rejection is on the installment, and the order waits for payment again.
  if (payment.release || !initial?.rejectedAt) return null;
  const reason = clean(initial.rejectionReason);
  const payBy = express.payBy ?? payment.options?.payBy ?? null;
  const base = { mode: "checked" as const, reason, rejectedAt: initial.rejectedAt, payBy, lateReceiptSent, cancelled };
  if (lateReceiptSent) return { ...base, status: "closed" };
  if (payment.status !== "not_submitted") return null;
  if (cancelled) return (express.events ?? []).some((event) => event.state === "payment_expired") ? { ...base, status: "expired" } : null;
  if (order.state !== "awaiting_initial_payment") return null;
  // Only GRIDGO's own time closes the window; an unknown clock leaves it to GRIDGO's cancel.
  if (clockKnown && payBy && Date.parse(payBy) <= now) return { ...base, status: "expired" };
  return { ...base, status: "send" };
}

/** Whether GRIDGO's deadline has passed by GRIDGO's own clock, read now. */
export function deadlinePassed(payBy: string | null | undefined, now: number, clockKnown: boolean = serverClockKnown()): boolean {
  return clockKnown && Boolean(payBy) && Date.parse(payBy as string) <= now;
}

/** The first line of every rejection: what happened, in plain words. */
export const RECEIPT_NOT_CONFIRMED = "GRIDGO could not confirm your payment.";

/** Directly above the form: a client who already paid fixes the evidence, never pays twice. */
export const ALREADY_PAID_LINE =
  "Already paid? You don't need to pay again. Send a clearer screenshot or the right reference number. Haven't paid yet? Use the QR below.";

/** The reason Operations gave, or a plain line when it gave none. */
export function rejectionReasonLine(rejection: Pick<ReceiptRejection, "reason">): string {
  return rejection.reason ? `Reason: ${rejection.reason}` : "Operations did not give a reason. Check the screenshot and reference, then send it again.";
}

/** Where the order stands meanwhile, by its state: nothing is handed over until the payment is confirmed. */
export function resendWaitLine(order: Pick<Order, "fulfillmentMode" | "state">): string {
  const handover = order.fulfillmentMode === "delivery" ? "Delivery" : "Pickup";
  if (order.state === "awaiting_collection") return "It is ready. Pickup waits until GRIDGO confirms your payment.";
  if (order.state === "ready_for_dispatch") return "It is ready. Delivery waits until GRIDGO confirms your payment.";
  return `The shop is working on it. ${handover} waits until GRIDGO confirms your payment.`;
}

/** When GRIDGO no longer takes a receipt here: what happened and what is next. */
export function resendClosedWords(rejection: ReceiptRejection): { title: string; line: string } {
  if (rejection.lateReceiptSent) {
    return {
      title: "GRIDGO is checking your receipt",
      line: "Operations checks the receipt you sent by hand and contacts you. You don't need to send it again.",
    };
  }
  if (rejection.status === "expired") {
    return {
      title: "Time to send a receipt ran out",
      line: rejection.cancelled
        ? "This request was closed. If you already paid, message GRIDGO with your receipt."
        : "The time to send a new receipt is over. If you already paid, message GRIDGO with your receipt.",
    };
  }
  if (rejection.status === "unavailable") {
    return {
      title: "Payment not confirmed",
      line: "GRIDGO can't take a new receipt here right now. Message GRIDGO with your receipt and Operations sorts it out.",
    };
  }
  return {
    title: "Payment not confirmed",
    line: rejection.cancelled
      ? "This order was cancelled before GRIDGO could confirm a payment. If money left your account, message GRIDGO with your receipt."
      : "This order is closed, so it no longer takes a new receipt here. Message GRIDGO with your receipt and Operations sorts it out.",
  };
}

/** What a receipt send says when it did not go through; every one of these reads the order again. */
export type ReceiptRefusal = { line: string; expired: boolean };

/** The answer never came: the app cannot tell whether GRIDGO has the receipt. */
export const RECEIPT_UNCERTAIN = "The app could not tell whether GRIDGO got your receipt. Checking your order now.";

/**
 * Express Pay's refusals of a receipt sent after a rejection, in plain words.
 * Never "nothing was charged" or "already paid": the app cannot know either.
 */
export function receiptRefusal(code: string | null): ReceiptRefusal {
  switch (code) {
    case "express_payment_expired":
      return { line: "The time to send a new receipt ran out. If you already paid, message GRIDGO with your receipt.", expired: true };
    case "express_payment_not_due":
    case "express_late_receipt_pending":
    case "express_qr_unavailable":
      return { line: "This order moved on before your receipt arrived. Here is where it stands now.", expired: false };
    case "express_file_replacement_acknowledgement_required":
      return { line: "Tick the rule about changing your file, then send the receipt again.", expired: false };
    case "payment_reference_required":
      return { line: "Add the reference number from your receipt.", expired: false };
    case "payment_proof_already_used":
      return { line: "That receipt was already used on another order.", expired: false };
    case "payment_reference_already_used":
      return { line: "That reference was already used on another order.", expired: false };
    case "file_not_ready":
      return { line: "Your receipt is still uploading. Try again in a moment.", expired: false };
    case "file_not_found":
    case "payment_proof_invalid":
      return { line: "Add the receipt again, then send it.", expired: false };
    default:
      return { line: "GRIDGO did not take that receipt. Check it and try again, or message GRIDGO.", expired: false };
  }
}

/** The order screen's way into an accept-first payment: never the ordinary installment form. */
export type ExpressPaymentEntry =
  | { kind: "resend" | "expired" | "closed"; rejection: ReceiptRejection }
  /** A first payment still due: it is paid on the Express screen. */
  | { kind: "pay" };

export function expressPaymentEntry(
  order: RejectionOrder,
  now: number,
  clockKnown: boolean = serverClockKnown(),
): ExpressPaymentEntry | null {
  const express = order.expressOrder;
  if (express?.acceptFlow !== 2) return null;
  const rejection = receiptRejection(order, now, clockKnown);
  if (rejection) {
    if (rejection.status === "send") return { kind: "resend", rejection };
    if (rejection.status === "expired") return { kind: "expired", rejection };
    if (rejection.status === "checking") return null;
    return { kind: "closed", rejection };
  }
  if (order.state === "awaiting_initial_payment" && express.payment?.status === "not_submitted") return { kind: "pay" };
  return null;
}
