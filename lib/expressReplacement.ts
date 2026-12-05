import { formatPhp, type ExpressReplacementQuote, type Order, type PlatformSettings, type Refund } from "@/lib/api";
import { openChangeRequest } from "@/lib/orderChanges";
import { acceptFirstStage, refusalOf } from "@/lib/acceptFirst";
import { formatTimelineStamp } from "@/lib/relativeTime";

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

export function needsReplacementAcknowledgement(settings: PlatformSettings | null, order: Order) {
  return (
    settings?.expressFileReplacementEnabled === true &&
    settings.expressFileReplacementAcknowledgementRequired === true &&
    !order.expressOrder?.fileReplacement?.acknowledgedAt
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
  if (initial?.status === "not_submitted" && ["waiting", "rerouted", "discussing", "pay"].includes(stage)) return true;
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
      ? "This shop has no price for this file. Continuing requests a full refund before you choose another printer."
      : "This shop has no price for this file. Continue to choose another printer.";
  }
  if (quote.canSend === false) return "The top-up is unavailable for this file.";
  if (quote.mode === "resend") return "The shop will confirm the price before you pay.";
  return null;
}

export function replacementSendLabel(quote: ExpressReplacementQuote) {
  if (quote.quoteStatus === "no_shop_price") {
    return quote.mode === "paid_reaccept" ? "Request refund and reroute" : "Find another printer";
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
): { headline: string; detail: string } | null {
  if (!["requested", "reviewed"].includes(refund.status)) return null;
  return {
    headline: amount != null ? `GRIDGO is returning ${formatPhp(amount)}` : "GRIDGO is refunding this order",
    detail: refund.destination
      ? "The shop couldn't take your new file, so this order is cancelled. Operations is checking your receiving QR, then sends the money."
      : "The shop couldn't take your new file, so this order is cancelled. Add your receiving QR so Operations can send the money.",
  };
}

export const replacementRefundReason = "The shop couldn't take your new file, so GRIDGO cancelled this order and started a full refund.";

export function replacementRefundHistoryLabel(kind: string): string | null {
  return kind === "requested" ? "Order cancelled · refund started" : null;
}
