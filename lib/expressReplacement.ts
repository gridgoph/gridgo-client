import { formatPhp, type ExpressReplacementQuote, type Order, type PlatformSettings } from "@/lib/api";
import { openChangeRequest } from "@/lib/orderChanges";
import { acceptFirstStage, refusalOf } from "@/lib/acceptFirst";

export const replacementRule = "I understand that printing locks my file and I can send up to two changes before then.";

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
    if (order.expressOrder?.status === "accepted") return "The shop accepted your file.";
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

export function replacementQuoteText(quote: ExpressReplacementQuote) {
  if (quote.quoteStatus === "no_shop_price") {
    return quote.mode === "paid_reaccept"
      ? "This shop has no price for this file. Continuing requests a full refund before you choose another printer."
      : "This shop has no price for this file. Continue to choose another printer.";
  }
  if (quote.canSend === false) return "The top-up is unavailable for this file.";
  if (quote.mode === "resend") return "The shop will confirm the price before you pay.";
  if (quote.requiresPayment && quote.differenceMinor != null)
    return `Difference to pay · ${formatPhp(quote.differenceMinor)}`;
  return "No additional payment. Your original charge stays the same.";
}

export function replacementSendLabel(quote: ExpressReplacementQuote) {
  if (quote.quoteStatus === "no_shop_price") {
    return quote.mode === "paid_reaccept" ? "Request refund and reroute" : "Find another printer";
  }
  if (quote.canSend !== true && quote.quoteStatus !== "awaiting_shop") return null;
  return quote.requiresPayment ? "Continue to top-up" : "Send replacement to shop";
}
