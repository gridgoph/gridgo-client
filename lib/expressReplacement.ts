import { formatPhp, type ExpressReplacementQuote, type Order, type PlatformSettings, type Refund } from "@/lib/api";
import { openChangeRequest } from "@/lib/orderChanges";
import { acceptFirstStage, refusalOf } from "@/lib/acceptFirst";
import { formatTimelineStamp } from "@/lib/relativeTime";
import { replacementCauseLine } from "@/lib/replacementCancel";

export const replacementRule =
  "I understand that printing locks my file, I can send up to two changes before then, and if the shop refuses a change or doesn't answer in 1 minute, this order is cancelled and refunded in full.";

/** What a sent replacement can cost the client, said before they send it (finding 1). */
export function replacementRisk(quote: ExpressReplacementQuote): string | null {
  if (quote.quoteStatus === "no_shop_price") return null;
  if (quote.mode === "paid_reaccept") {
    return quote.requiresPayment
      ? "Once your top-up is confirmed, the shop has 1 minute to accept. If it refuses or doesn't answer, this order is cancelled and everything you paid is refunded. Then you choose another printer."
      : "The shop has 1 minute to accept. If it refuses or doesn't answer, this order is cancelled and refunded in full. Then you choose another printer.";
  }
  return "The shop has 1 minute to accept. If it refuses or doesn't answer, you choose another printer.";
}

/** The rule line under Replace file (finding 7). */
export function changesLeftLine(changesLeft: number) {
  if (changesLeft <= 0) return "No file changes left.";
  return `You can change the file until printing starts · ${changesLeft} ${changesLeft === 1 ? "change" : "changes"} left`;
}

/** The line a client reads while the shop decides on a paid replacement (finding 4). */
export const pendingRefusalLine = "If the shop refuses, this order is cancelled and refunded in full.";

/**
 * The order-details entry while a file change holds production: a top-up
 * window, its check, or the shop's answer (finding 6). The order's own state
 * still reads "payment confirmed", so this is the line that says why work waits.
 */
export function fileChangeEntry(order: Order): { line: string; action: string } | null {
  const record = order.expressOrder?.fileReplacement;
  if (!record) return null;
  if (record.pending) return { line: `Printing waits for the shop to accept your new file. ${pendingRefusalLine}`, action: "View file change" };
  if (record.latest?.shopAnswer !== "awaiting_payment") return null;
  const payment = record.payment;
  if (payment?.status === "pending_confirmation") {
    return { line: "Printing waits while Operations checks your top-up receipt.", action: "View file change" };
  }
  return {
    line: payment
      ? `Printing waits. Pay ${formatPhp(payment.amountMinor)} before ${formatTimelineStamp(payment.payBy)}, or keep your original file.`
      : "Printing waits until you pay the difference or keep your original file.",
    action: "View replacement top-up",
  };
}

/** What the client pays and what is not returned (finding 3). */
export function replacementPriceLines(quote: ExpressReplacementQuote): { heading: string; detail: string | null } | null {
  if (quote.quoteStatus === "no_shop_price" || quote.quotedTotalMinor == null) return null;
  if (quote.mode === "resend") return { heading: `New price · ${formatPhp(quote.quotedTotalMinor)}`, detail: null };
  const paid = quote.paidTotalMinor;
  if (quote.requiresPayment && quote.differenceMinor != null) {
    return {
      heading: `Pay ${formatPhp(quote.differenceMinor)} more`,
      detail:
        paid != null
          ? `You paid ${formatPhp(paid)}. This file costs ${formatPhp(quote.quotedTotalMinor)}.`
          : `This file costs ${formatPhp(quote.quotedTotalMinor)}.`,
    };
  }
  if (paid == null) return { heading: "Nothing more to pay", detail: "What you paid stays the same." };
  return {
    heading: "Nothing more to pay",
    detail:
      quote.quotedTotalMinor < paid
        ? `You paid ${formatPhp(paid)}. This file would cost ${formatPhp(quote.quotedTotalMinor)}, but the difference is not returned.`
        : `You paid ${formatPhp(paid)}. What you paid stays the same.`,
  };
}

export function needsReplacementAcknowledgement(settings: PlatformSettings | null, order?: Order) {
  return (
    settings?.expressFileReplacementEnabled === true &&
    settings.expressFileReplacementAcknowledgementRequired === true &&
    !order?.expressOrder?.fileReplacement?.acknowledgedAt
  );
}

export function printingLocked(order: Order) {
  const express = order.expressOrder;
  return (
    express?.fileReplacement?.locked === true ||
    ["printing", "ready", "picked_up", "delivered"].includes(express?.status ?? "")
  );
}

export function canReplaceFile(order: Order, enabled: boolean, now: number) {
  const express = order.expressOrder;
  const replacement = express?.fileReplacement;
  if (
    !enabled ||
    !express ||
    !express.currentSupplierId ||
    order.basketId ||
    order.groupOrder ||
    order.refundHold ||
    openChangeRequest(order) ||
    printingLocked(order) ||
    !order.productionItems?.length ||
    !express.printSettings?.length ||
    replacement?.changesLeft === 0 ||
    replacement?.pending ||
    replacement?.latest?.shopAnswer === "awaiting_payment" ||
    replacement?.refund
  )
    return false;
  const initial = order.payments?.initial;
  const stage = acceptFirstStage(order, now);
  // Unpaid: GRIDGO refuses a new file while a started payment holds the price (gridgo-api#570).
  const paymentInProgress = express.payment?.start != null && !express.payment.release;
  if (initial?.status === "not_submitted" && ["waiting", "rerouted", "discussing", "pay"].includes(stage)) return !paymentInProgress;
  return (
    order.state === "payment_authorized" &&
    express.status === "accepted" &&
    initial?.status === "confirmed" &&
    (initial.method === "qr_manual" || initial.amountMinor === 0) &&
    order.payments?.final_online?.status === "not_required"
  );
}

export function replacementOutcome(order: Order) {
  const record = order.expressOrder?.fileReplacement;
  if (!record) return null;
  if (!record.latest && record.changesLeft < 2) {
    const answer = refusalOf(order.expressOrder);
    if (answer === "timed_out") return "The shop timed out on your replacement.";
    if (answer === "declined") return "The shop refused your replacement.";
  }
  if (record.pending) return "Waiting for the shop to accept your replacement.";
  switch (record.latest?.shopAnswer) {
    case "accepted":
      return "The shop accepted your replacement.";
    case "declined":
      return "The shop refused your replacement.";
    case "timed_out":
      return "The shop timed out on your replacement.";
    case "no_shop_price":
      return "The shop has no price for this file.";
    case "payment_cancelled":
      return "Top-up cancelled. The original file stays on your order.";
    case "payment_expired":
      return "Top-up timed out. The original file stays on your order.";
    case "awaiting_payment":
      return record.payment?.status === "pending_confirmation"
        ? "Operations is checking your receipt."
        : "Pay the difference to send your replacement.";
    default:
      return null;
  }
}

export function replacementQuoteText(quote: ExpressReplacementQuote): string | null {
  if (quote.quoteStatus === "no_shop_price") {
    return quote.mode === "paid_reaccept"
      ? "This shop has no price for this file. Continuing cancels this order now and starts a full refund. You choose another printer once the refund is settled."
      : "This shop has no price for this file. Continue to choose another printer.";
  }
  if (quote.canSend === false) return "The top-up is unavailable for this file.";
  if (quote.mode === "resend") return "The shop will confirm the price before you pay.";
  return null;
}

export function replacementSendLabel(quote: ExpressReplacementQuote) {
  if (quote.quoteStatus === "no_shop_price") {
    return quote.mode === "paid_reaccept" ? "Cancel order and get a refund" : "Find another printer";
  }
  if (quote.canSend !== true && quote.quoteStatus !== "awaiting_shop") return null;
  return quote.requiresPayment ? "Continue to top-up" : "Send replacement to shop";
}

/**
 * A refund GRIDGO raised because the shop refused (or never answered) a paid
 * replacement (finding 2). The client did not ask for it, nothing is paused,
 * and the request text is the server's own working note, so the shared refund
 * copy is wrong here until Operations approves an amount.
 */
export function isReplacementRefund(order: Order | null | undefined, refundId: string) {
  return order?.expressOrder?.fileReplacement?.refund?.id === refundId;
}

export function replacementRefundHeadline(
  refund: Refund,
  amount: number | null | undefined,
  shopAnswer?: string | null,
): { headline: string; detail: string } | null {
  const cause = replacementCauseLine(shopAnswer);
  if (refund.status === "paid" && noCashRefund(refund)) {
    return {
      headline: "Refund completed. No money was sent",
      detail: "This order was paid with a voucher, so there was no cash to return. Operations recorded the voucher remedy.",
    };
  }
  if (!["requested", "reviewed"].includes(refund.status)) return null;
  if (noCashRefund(refund)) {
    return {
      headline: "Your order is cancelled",
      detail: `${cause} ${voucherRemedyLine}`,
    };
  }
  return {
    headline: amount != null ? `GRIDGO is returning ${formatPhp(amount)}` : "GRIDGO is refunding this order",
    detail: refund.destination
      ? `${cause} Operations is checking your receiving QR, then sends the money.`
      : `${cause} Add your receiving QR so Operations can send the money.`,
  };
}

/**
 * The replacement-only reading of a refund, for every client surface that
 * draws one (refund screen, order-details card). Null for any other refund, so
 * ordinary refunds keep today's copy while the rollout switch is off.
 */
export function replacementRefundView(order: Order | null | undefined, refund: Refund) {
  if (!isReplacementRefund(order, refund.id)) return null;
  const noCash = noCashRefund(refund);
  return {
    copy: replacementRefundHeadline(
      refund,
      order?.expressOrder?.fileReplacement?.refund?.amountMinor,
      order?.expressOrder?.fileReplacement?.latest?.shopAnswer,
    ),
    noCash,
    // No transfer happens on a voucher remedy, so the Requested → Sent rail does not apply.
    showRail: !noCash,
  };
}

/** The WHY card: what happened, and — on a voucher-only order — that no cash comes back (UX re-check N9). */
export function replacementRefundReason(shopAnswer: string | null | undefined, noCash: boolean): string {
  const cause = replacementCauseLine(shopAnswer);
  return noCash
    ? `${cause} You paid with a voucher, so Operations closes it with a voucher remedy.`
    : `${cause} GRIDGO started a full refund.`;
}

/** Where a refund breakdown would stand on a voucher remedy: a voucher given, never ₱0.00 of a total (N8). */
export const voucherRemedyBreakdown = "Paid with a voucher, so there was no cash to return.";

export function replacementRefundHistoryLabel(kind: string): string | null {
  return kind === "requested" ? "Order cancelled · refund started" : null;
}

/**
 * When a change slot is used (review finding 4): on send, on Operations
 * confirming a top-up (cancelling or letting it expire keeps the slot), or on
 * confirming a no-price decision.
 */
export function replacementSlotNote(quote: ExpressReplacementQuote, changesLeft: number): string | null {
  if (!replacementSendLabel(quote)) return null;
  const left = `1 of your ${changesLeft} ${changesLeft === 1 ? "change" : "changes"} left`;
  if (quote.quoteStatus === "no_shop_price") return `Confirming uses ${left}.`;
  if (quote.requiresPayment) return `Uses ${left} once Operations confirms your top-up. Cancelling the top-up keeps it.`;
  return `Sending uses ${left}.`;
}

/** No client cash on this order: a voucher remedy, settled with no QR and no transfer (review finding 1). */
export function noCashRefund(refund: Refund | null | undefined): boolean {
  return refund?.noCashSettlementEligible === true || refund?.settlement?.noCashSettlement === true;
}

export const voucherRemedyLine =
  "You paid with a voucher, so no money is sent back. Operations closes this with a voucher remedy, then you can choose another printer.";
