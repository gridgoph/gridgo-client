import type { HeldPayment, Order, Refund } from "@/lib/api";
import { readyByDate } from "@/lib/readyTime";

export const RELEASE_CONFIRMATION =
  "Got it releases the payment and closes your check window now. You won’t be able to report a problem with this order afterward.";

/** The server records release. A due date alone never means the money was released. */
export function heldPaymentView(payment?: HeldPayment | null) {
  if (!payment) return null;
  const due = readyByDate(payment.releaseDueAt);
  const released = readyByDate(payment.releasedAt);
  switch (payment.status) {
    case "held":
      return {
        title: "Paid and held by GRIDGO",
        detail: due
          ? `Automatic release on ${due} unless you report a problem. Tap Got it to release earlier.`
          : "After pickup or delivery, you have 24 hours to check your order. Report a problem to pause release.",
      };
    case "disputed":
      return { title: "Payment on hold", detail: "Operations is reviewing your report. Automatic release is paused." };
    case "released":
      return {
        title: "Payment released",
        detail: [
          payment.releasedBy === "client" ? "You confirmed receipt" : payment.releasedBy === "timer" ? "Check window ended" : null,
          released,
        ].filter(Boolean).join(" · "),
      };
    case "refund_pending":
      return { title: "Refund pending", detail: "Operations is checking the payment and refund. No transfer has been confirmed." };
    case "refunded":
      return { title: "Refunded", detail: "GRIDGO has completed the refund." };
    default:
      return null;
  }
}

export function heldRefund(order: Pick<Order, "heldPayment">) {
  return order.heldPayment?.status === "refund_pending" || order.heldPayment?.status === "refunded";
}

// The API keeps shopFailureRefund private. Match its specific ledger entry,
// never a date, a missing QR, or a client's own cancellation after recovery.
export function shopFailureRefundView(order: Order | null | undefined, refund: Refund) {
  if (!order?.heldPayment || refund.kind !== "cancellation" || refund.orderId !== order.id ||
    refund.reason !== "The shop could not fulfil this order. Return the full verified collection.") return null;
  const noCash = refund.noCashSettlementEligible === true || refund.settlement?.noCashSettlement === true;
  const copy = noCash ? {
    headline: refund.status === "paid" ? "Voucher remedy complete" : "Voucher remedy pending",
    detail: "This order was covered by a voucher. No money will be transferred.",
  } : ["requested", "reviewed"].includes(refund.status) ? {
    headline: "GRIDGO started a full refund",
    detail: refund.destination
      ? "The shop could not complete your order. Operations is checking your receiving account."
      : "The shop could not complete your order. Add your receiving QR so Operations can return your payment.",
  } : null;
  return { noCash, copy, showRail: !noCash };
}
