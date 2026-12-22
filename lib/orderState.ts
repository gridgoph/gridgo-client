import { cashDebtOutstanding, isCashOrder } from "@/lib/cash";
/**
 * Client-facing order state vocabulary.
 *
 * Pure helpers so list chips, detail timelines, and tests share one map of
 * label + tone + icon. Colour never carries meaning alone.
 *
 * The states are the ones in `docs/OPERATIONAL_MODEL_V2_API.md`. The supplier
 * proof loop was removed from the platform, so `supplier_proof_*` is gone; the
 * single `awaiting_payment` step is now the two halves of the digital payment.
 *
 * Tone/icon strings match `StatusChip` props without importing UI from lib.
 */

import { replacementCancelled, replacementCancelledLine } from "@/lib/replacementCancel";
import { paymentStatusLabel } from "@/lib/copy";
import { FILE_CHECK_AFTER_PAYMENT } from "@/lib/checkout";
import type { Order } from "@/lib/api";
import { formatPhp } from "@/lib/api";
import {
  balanceDue,
  downpaymentDue,
  installmentUnderReview,
  isInstallmentConfirmed,
  payActionTitle,
  paymentInstallment,
  paysInFull,
} from "@/lib/payment";
import { orderReviewView, reviewWaitingLine, waitingForReviewLabel } from "@/lib/operatingHours";
import { rescheduleNextAction, rescheduleView, rescheduleWaitingOn } from "@/lib/reschedule";
import { deliveryPinNextAction } from "@/lib/deliveryPin";
import { changeNextAction, changeWaitingOn } from "@/lib/orderChanges";
import { shopRecoveryNextAction, shopRecoveryRefundId, shopRecoveryView, shopRecoveryWaitingOn } from "@/lib/shopRecovery";
import { refundStatusMeta } from "@/lib/refunds";
import { RECEIPT_KEPT, RECEIPT_NOT_CONFIRMED, receiptRejection } from "@/lib/expressResend";
import { orderPrintingMinor } from "@/lib/serviceFee";
import {
  VOUCHER_CASH_BLOCKED_PAY,
  VOUCHER_CASH_BLOCKED_TITLE,
  voucherCashBlocked,
  voucherCashClosable,
} from "@/lib/voucherCashBlocked";

export type OrderStatusTone = "success" | "warning" | "error" | "info" | "neutral";
export type OrderStatusIcon =
  | "circle-check"
  | "triangle-alert"
  | "circle-x"
  | "clock"
  | "square-pen";

export type OrderStateMeta = {
  label: string;
  tone: OrderStatusTone;
  icon: OrderStatusIcon;
};

/** Human labels for every pilot state the client may see. */
const STATE_META: Record<string, OrderStateMeta> = {
  draft: { label: "Draft", tone: "neutral", icon: "square-pen" },
  submitted: { label: "Submitted", tone: "info", icon: "clock" },
  needs_qa: { label: "In artwork check", tone: "info", icon: "clock" },
  client_correction: { label: "Needs correction", tone: "warning", icon: "triangle-alert" },
  proof_approval: { label: "Proof approval", tone: "warning", icon: "square-pen" },
  approved_for_matching: { label: "Finding a supplier", tone: "info", icon: "clock" },
  supplier_assigned: { label: "Supplier reviewing", tone: "info", icon: "clock" },
  awaiting_initial_payment: { label: "Initial payment due", tone: "warning", icon: "triangle-alert" },
  initial_payment_review: { label: "Checking your payment", tone: "info", icon: "clock" },
  awaiting_downpayment: { label: "Downpayment due", tone: "warning", icon: "triangle-alert" },
  downpayment_review: { label: "Checking your payment", tone: "info", icon: "clock" },
  payment_authorized: { label: "Downpayment confirmed", tone: "success", icon: "circle-check" },
  production: { label: "In production", tone: "info", icon: "clock" },
  supplier_self_qc: { label: "Printing and packing", tone: "info", icon: "clock" },
  ready_for_dispatch: { label: "Ready for dispatch", tone: "info", icon: "clock" },
  rider_assigned: { label: "Rider assigned", tone: "info", icon: "clock" },
  picked_up: { label: "Picked up", tone: "info", icon: "clock" },
  out_for_delivery: { label: "Out for delivery", tone: "info", icon: "clock" },
  awaiting_collection: { label: "Ready for pickup", tone: "success", icon: "circle-check" },
  delivered: { label: "Delivered", tone: "success", icon: "circle-check" },
  issue_window_open: { label: "Check your delivery", tone: "warning", icon: "triangle-alert" },
  completed: { label: "Completed", tone: "success", icon: "circle-check" },
  payout_released: { label: "Completed", tone: "success", icon: "circle-check" },
  // Reached by an Operations cancellation, and by a refund settled before
  // handover. Neither is a failure the client caused, so it carries no red.
  cancelled: { label: "Cancelled", tone: "neutral", icon: "circle-x" },
};

/**
 * A collecting client is not being delivered to.
 *
 * A rider does carry the job, but only from the shop to the GRIDGO Office
 * counter — two of GRIDGO's own places. Telling the client it is "out for
 * delivery" describes an errand of ours as their delivery, and sends them
 * looking out of a window instead of to the counter. Only the states where
 * something travels differ; everything before that is the same job.
 */
const COLLECT_META: Record<string, OrderStateMeta> = {
  rider_assigned: { label: "Being collected from the shop", tone: "info", icon: "clock" },
  picked_up: { label: "On the way to GRIDGO Office", tone: "info", icon: "clock" },
  out_for_delivery: { label: "On the way to GRIDGO Office", tone: "info", icon: "clock" },
  delivered: { label: "Collected", tone: "success", icon: "circle-check" },
  issue_window_open: { label: "Check your order", tone: "warning", icon: "triangle-alert" },
};

type RouteFields = Pick<Order, "fulfillmentMode"> & Partial<Pick<Order, "orderType" | "expressOrder">>;

/**
 * True when the client collects at the shop that printed it: an Express
 * pickup. No rider is ever called and nothing goes to GRIDGO Office, so the
 * client must never be told to wait for one or go there (QA
 * dev-voucherhistory-20261218). gridgo-api's `collectedAtShop` is the same rule.
 */
export function collectsAtShop(order: RouteFields): boolean {
  return order.fulfillmentMode === "pickup" && (order.orderType === "express" || !!order.expressOrder);
}

/** True when the client fetches this order from the GRIDGO Office counter. */
export function collectsAtOffice(order: RouteFields): boolean {
  return order.fulfillmentMode === "pickup" && !collectsAtShop(order);
}

/**
 * The payment states, for an order paid in full up front. There is one
 * payment and no balance behind it, so none of them may say "downpayment".
 */
const PAID_IN_FULL_META: Record<string, OrderStateMeta> = {
  awaiting_initial_payment: { label: "Payment due", tone: "warning", icon: "triangle-alert" },
  awaiting_downpayment: { label: "Payment due", tone: "warning", icon: "triangle-alert" },
  payment_authorized: { label: "Payment confirmed", tone: "success", icon: "circle-check" },
};

/**
 * An Express request still asking shops (UX review C-09): no shop has
 * accepted, so "Supplier reviewing" is the wrong word, and a pricier next shop
 * or three refusals leave the choice with the client.
 */
const EXPRESS_ASKING_META: OrderStateMeta = { label: "Waiting for a shop", tone: "info", icon: "clock" };
const EXPRESS_CHOICE_META: OrderStateMeta = { label: "Your choice needed", tone: "warning", icon: "triangle-alert" };

/** An Express request stopped on the client's choice: a pricier next shop, or no shop after three. */
export function expressChoiceWaiting(order: Partial<Pick<Order, "state" | "expressOrder">>): boolean {
  const reroute = order.expressOrder?.reroute?.status;
  return order.state === "supplier_assigned" && (reroute === "price_check" || reroute === "exhausted");
}

/** Work held while the client or Operations settles a shop change. */
const PAUSED_META: OrderStateMeta = { label: "Paused", tone: "warning", icon: "clock" };

const FALLBACK: OrderStateMeta = {
  label: "In progress",
  tone: "neutral",
  icon: "clock",
};

type PaymentFields = Pick<Order, "payments"> & Partial<Pick<Order, "cash" | "expressOrder" | "paymentStatus">>;

/**
 * What the order's own payment record says about the up-front payment.
 * `open`: nothing confirmed and nothing being checked, as with cash not collected yet.
 */
export type UpfrontPayment = "confirmed" | "checking" | "rejected" | "open";

/**
 * Cash and small Express receipts let the shop start before the money is
 * confirmed, so `payment_authorized` alone never proves a payment.
 */
export function upfrontPayment(order: PaymentFields): UpfrontPayment {
  if (isCashOrder(order)) return ["collected", "no_show_repaid"].includes(order.cash?.status ?? "") ? "confirmed" : "open";
  const installment = paymentInstallment(order, "downpayment");
  const payment = order.expressOrder?.payment;
  const status = installment?.status ?? payment?.status;
  // A voucher that covers everything leaves nothing to pay.
  if (["confirmed", "legacy_confirmed", "not_required"].includes(status ?? "") || installment?.amountMinor === 0) return "confirmed";
  // A receipt kept for Operations outranks the rejection before it.
  if (status === "pending_confirmation" || payment?.lateReceipt) return "checking";
  if (status === "rejected") return "rejected";
  if (status === "not_submitted") return installment?.rejectedAt || payment?.release?.receiptRejected ? "rejected" : "open";
  // A status this build does not know, or no payment detail: the order's own summary decides.
  if (order.paymentStatus === "initial_payment_pending") return "checking";
  if (status) return PAID_SUMMARIES.includes(order.paymentStatus ?? "") ? "confirmed" : "open";
  // Older orders carry no detail, and read as paid.
  return order.paymentStatus === "cash_due" ? "open" : "confirmed";
}

const PAID_SUMMARIES = ["paid", "initial_payment_confirmed", "downpayment_confirmed", "authorized"];

/**
 * Whether the shop was let in before the money was confirmed: cash, or an
 * Express release. It stays true after the payment is settled or rejected, so
 * the history keeps saying what was true at that step.
 */
export function startedBeforePayment(order: PaymentFields): boolean {
  const payment = order.expressOrder?.payment;
  return isCashOrder(order) || !!payment?.release || payment?.method === "cash_at_pickup" || upfrontPayment(order) !== "confirmed";
}

const UNCONFIRMED_META: Record<Exclude<UpfrontPayment, "confirmed">, OrderStateMeta> = {
  checking: STATE_META.initial_payment_review,
  rejected: { label: "Payment not confirmed", tone: "warning", icon: "triangle-alert" },
  open: { label: "Ready for production", tone: "info", icon: "clock" },
};

/**
 * The payment words beside an order's price. GRIDGO's summary goes back to
 * `unpaid` when a receipt is rejected, so the payment record says the rest and
 * the words agree with the chip.
 */
export function orderPaymentLabel(order: PaymentFields & Pick<Order, "state"> & Partial<Pick<Order, "balanceMinor" | "downpaymentPercent">>): string {
  const inFull = paysInFull(order);
  // An Express order cancelled before its counter cash was paid keeps `cash_due`.
  if (order.state === "cancelled" && order.paymentStatus === "cash_due") return paymentStatusLabel("cancelled_unpaid");
  // Cash cannot be taken for it, so "Cash not paid yet" would send the client to the counter.
  if (voucherCashBlocked(order)) return VOUCHER_CASH_BLOCKED_PAY;
  if (!order.paymentStatus || order.paymentStatus === "unpaid") {
    const first = paymentInstallment(order, "downpayment");
    const final = paymentInstallment(order, "balance");
    // The regular orders response can omit the summary. Use actual installment
    // evidence, never the legacy fulfillment fallback in upfrontPayment alone.
    if (!inFull && final?.status === "pending_confirmation") return paymentStatusLabel("final_online_pending");
    if (!inFull && final?.status === "confirmed") return paymentStatusLabel("paid");
    const payment = upfrontPayment(order);
    if (payment === "checking") return paymentStatusLabel("initial_payment_pending", inFull);
    if (payment === "rejected") return UNCONFIRMED_META.rejected.label;
    if (first?.status === "confirmed" || first?.status === "legacy_confirmed") {
      return paymentStatusLabel("initial_payment_confirmed", inFull);
    }
    if (!order.paymentStatus && !first) {
      if (order.state === "initial_payment_review" || order.state === "downpayment_review") {
        return paymentStatusLabel("initial_payment_pending", inFull);
      }
      // Unknown payment data carries no evidence either way.
      return "";
    }
  }
  return paymentStatusLabel(order.paymentStatus, inFull);
}

/** The chip already states that the full payment is under review. */
export function repeatsPaymentCheck(meta: OrderStateMeta, line: string | null): boolean {
  return (meta === STATE_META.initial_payment_review || meta === STATE_META.downpayment_review) &&
    (line === meta.label || line === paymentStatusLabel("initial_payment_pending", true));
}

/** The line under an authorized order whose payment is not confirmed. */
function unconfirmedLine(order: Order, payment: Exclude<UpfrontPayment, "confirmed">): string {
  const blocked = voucherCashBlocked(order);
  if (blocked) return blocked.message;
  if (payment === "checking") return order.expressOrder?.payment?.lateReceipt ? `${RECEIPT_KEPT.title}.` : "We are checking your payment.";
  if (payment === "rejected") {
    // A released receipt has no deadline, so the clock does not matter here.
    const takesNew = receiptRejection(order, 0, false)?.status === "send";
    return `${RECEIPT_NOT_CONFIRMED} ${takesNew ? "Open the order to send a new receipt." : "Message GRIDGO with your receipt."}`;
  }
  const cashDue = order.cash ? order.cash.status === "due"
    : order.paymentStatus === "cash_due" || order.expressOrder?.payment?.method === "cash_at_pickup";
  if (cashDue && order.fulfillmentMode !== "pickup") return CASH_TO_RIDER;
  // Only an Express pickup is collected, and paid for, at the shop.
  if (cashDue && order.expressOrder) return "The shop starts your job next. Cash at pickup: pay at the shop counter.";
  return "The shop starts your job next.";
}

const CASH_TO_RIDER = "The shop starts your job next. Pay the rider in cash.";

export function getOrderStateMeta(
  state: string,
  fulfillmentMode?: string | null,
  paidInFull = false,
  payment: UpfrontPayment = "confirmed",
): OrderStateMeta {
  if (payment !== "confirmed" && state === "payment_authorized") return UNCONFIRMED_META[payment];
  // Never surface snake_case API states. Unknown → neutral "In progress".
  if (fulfillmentMode === "pickup" && COLLECT_META[state]) return COLLECT_META[state];
  if (paidInFull && PAID_IN_FULL_META[state]) return PAID_IN_FULL_META[state];
  return STATE_META[state] ?? FALLBACK;
}

/** An order's own chip: its state, its route, and its payment plan. */
export function orderStateMeta(
  order: Pick<Order, "state" | "fulfillmentMode" | "payments"> &
    Partial<Pick<Order, "balanceMinor" | "downpaymentPercent" | "shopRecovery" | "rescheduleRequest" | "review" | "expressOrder" | "heldPayment" | "cash" | "paymentStatus">>,
): OrderStateMeta {
  if (order.heldPayment?.status === "disputed") return { label: "Issue under review", tone: "info", icon: "clock" };
  if (order.heldPayment?.status === "refund_pending") return { label: "Refund pending", tone: "info", icon: "clock" };
  // The shop could not take the job (finding N1): gridgo-api leaves the fulfilment state where it was,
  // so ahead of every fulfilment label the chip says what holds it — the client's choice, or the
  // refund they chose, in the refund's own words — until GRIDGO closes the order.
  if (order.state !== "cancelled") {
    // Cash was chosen before it closed for this voucher: not "Ready for pickup", and ahead of the
    // GRIDGO recovery that closes it, which the client finishes from this order.
    if (voucherCashBlocked(order)) return VOUCHER_CASH_BLOCKED_META;
    if (shopChangeStopsJob(order)) return PAUSED_META;
    const refundId = shopRecoveryRefundId(order);
    if (refundId) return refundStatusMeta(order.shopRecovery?.status === "refunded" ? "paid" : "requested");
  }
  if (order.expressOrder && order.state === "supplier_assigned") return expressChoiceWaiting(order) ? EXPRESS_CHOICE_META : EXPRESS_ASKING_META;
  // An Express pick-up is collected at the shop the moment it is ready: no rider is dispatched.
  if (order.expressOrder && order.fulfillmentMode === "pickup" && order.state === "ready_for_dispatch") return EXPRESS_PICKUP_READY_META;
  // The state is still "In production" on the server while the shop question
  // is open, but nothing is being printed; the chip must not say otherwise.
  if (shopChangeStopsJob(order)) return PAUSED_META;
  // A refused or unanswered paid replacement cancels the order; the server's state still says paid.
  if (replacementCancelled(order)) return REPLACEMENT_CANCELLED_META;
  // A file change holds production while the top-up or the shop's answer is open (EFF9504F).
  if (fileChangeOpen(order)) return FILE_CHANGE_META;
  // Placed out of hours, or held by a closure: nothing moves until GRIDGO
  // opens, and the chip says so in GRIDGO's own words (gridgo-api#203).
  if (orderReviewView(order)) {
    return { label: waitingForReviewLabel(order.review), tone: "info", icon: "clock" };
  }
  return getOrderStateMeta(order.state, order.fulfillmentMode, paysInFull(order), upfrontPayment(order));
}

const VOUCHER_CASH_BLOCKED_META: OrderStateMeta = { label: VOUCHER_CASH_BLOCKED_TITLE, tone: "warning", icon: "triangle-alert" };
const EXPRESS_PICKUP_READY_META: OrderStateMeta = { label: "Ready for pickup", tone: "success", icon: "circle-check" };
const REPLACEMENT_CANCELLED_META: OrderStateMeta = { label: "Cancelled · refund in progress", tone: "error", icon: "circle-x" };
const FILE_CHANGE_META: OrderStateMeta = { label: "File change in progress", tone: "info", icon: "clock" };

/** An Express file replacement holds work: a top-up window, its check, or the shop's answer. */
function fileChangeOpen(order: Partial<Pick<Order, "expressOrder">>): boolean {
  const record = order.expressOrder?.fileReplacement;
  return !!record && (!!record.pending || record.latest?.shopAnswer === "awaiting_payment");
}

/** States where the client watches delivery (never controls it). */
export const TRACKING_STATES = ["rider_assigned", "picked_up", "out_for_delivery"] as const;

export function isTrackingState(state: string): boolean {
  return (TRACKING_STATES as readonly string[]).includes(state);
}

/** True while the job is waiting on the GRIDGO Office counter to be claimed. */
export function isAwaitingCollectionState(state: string): boolean {
  return state === "awaiting_collection";
}

/**
 * The one proof decision the client still owns: Operations' artwork proof,
 * before the job goes out for matching. The supplier print proof loop was
 * removed from the platform — what replaced it is milestone visibility.
 */
export function isProofApprovalState(state: string): boolean {
  return state === "proof_approval";
}

export function isClientCorrectionState(state: string): boolean {
  return state === "client_correction";
}

export function isIssueWindowState(state: string): boolean {
  return state === "issue_window_open";
}

/**
 * The one thing the client should do next, or null when the job is with
 * someone else. Drives the single yellow action on the order screen, so a
 * screen never carries two competing calls to act.
 *
 * It reads the payment record as well as the state, because both halves of the
 * payment are asked for from states that otherwise belong to someone else.
 */
export type OrderActionIcon =
  | "wallet"
  | "upload"
  | "square-pen"
  | "package-check"
  | "triangle-alert"
  | "clock"
  | "map-pin";

export type OrderNextAction = {
  /** Present only for a payable installment, in the order's stored terms. */
  amountDueMinor?: number;
  /** Sentence-case verb phrase for the action itself. */
  title: string;
  /** Why it is being asked of them now. */
  body: string;
  /**
   * How the action reads at a glance, on Home's needs-you docket.
   *
   * Keyed to the *action*, never to the state it was asked from: the balance
   * is asked for from `ready_for_dispatch` onward, and that state's own chip
   * is an info-blue clock. A blue clock over "Pay the remaining balance" tells a
   * client to wait for the one thing that is waiting on them.
   *
   * Money and corrections are amber attention, a decision is informational,
   * and a job on the counter is done and green. Colour never carries this on
   * its own — the verb is the headline, and the icon is the third signal, so
   * the docket still reads in grayscale.
   */
  tone: OrderStatusTone;
  icon: OrderActionIcon;
};

const STATE_ACTIONS: Record<string, OrderNextAction> = {
  client_correction: {
    title: "Replace the artwork",
    body: "Operations found something they cannot print from. Upload a corrected file and send this job back to them — the order, its quote and any payment stay as they are.",
    tone: "warning",
    icon: "upload",
  },
  proof_approval: {
    title: "Approve your artwork proof",
    body: "Operations has checked your file against the print specification. Approving sends this job out for supplier matching.",
    tone: "info",
    icon: "square-pen",
  },
  issue_window_open: {
    title: "Check your delivery",
    body: "Tell Operations while the issue window is open if anything is wrong with what arrived.",
    tone: "warning",
    icon: "triangle-alert",
  },
};

/**
 * The client turned the proof down, rather than Operations the file: the state is
 * the same, and only the step before it tells them apart. The order still waits
 * for the client's file, because nothing else moves it on (rel731 A-46).
 */
export function askedForProofChange(order: Pick<Order, "state" | "timeline">): boolean {
  if (order.state !== "client_correction") return false;
  const states = (Array.isArray(order.timeline) ? order.timeline : []).flatMap((entry) => (entry?.state ? [entry.state] : []));
  const before = states.filter((state, index) => state !== states[index - 1]);
  return before.at(-1) === "client_correction" && before.at(-2) === "proof_approval";
}

const PROOF_CHANGE_ACTION: OrderNextAction = {
  title: "Send your artwork again",
  body: "You asked for a change to your proof. Send your file again so Operations can check it. The order, its price and any payment stay as they are.",
  tone: "warning",
  icon: "upload",
};

/** The same two moments, for a client who is coming to fetch the job. */
const COLLECT_STATE_ACTIONS: Record<string, OrderNextAction> = {
  awaiting_collection: {
    title: "Collect at GRIDGO Office",
    body: "Your order is on the counter, paid for and ready. Open it for what to show the hub staff.",
    tone: "success",
    icon: "package-check",
  },
  issue_window_open: {
    title: "Check your order",
    body: "Tell Operations while the issue window is open if anything is wrong with what you collected.",
    tone: "warning",
    icon: "triangle-alert",
  },
};

/**
 * The shop could not take the job, or asked for more time and the client (or
 * Operations) has not settled it: work is held until they do. A request still
 * waiting on an answer, or one that expired, holds nothing — the shop carries
 * on toward the original date.
 */
function shopChangeStopsJob(
  order: Pick<Order, "state"> & Partial<Pick<Order, "shopRecovery" | "rescheduleRequest">>,
): boolean {
  const reschedule = rescheduleView(order);
  return shopRecoveryView(order) != null || (reschedule != null && !["answer", "expired"].includes(reschedule.kind));
}

export function orderNextAction(order: Order): OrderNextAction | null {
  // An open refund pauses the job: proofs, corrections, payments and the
  // issue window all wait on Operations' decision, so nothing is asked of
  // the client until it is made.
  if (order.refundHold || order.heldPayment?.status === "disputed" || order.heldPayment?.status === "refund_pending") return null;
  if (isIssueWindowState(order.state) && order.heldPayment && order.heldPayment.status !== "held") return null;
  // An order that cannot be paid in cash asks only for closing it, once GRIDGO opened the recovery.
  const blocked = voucherCashBlocked(order);
  if (blocked) {
    return voucherCashClosable(blocked)
      ? { title: "Close this order", body: blocked.message, tone: "warning", icon: "triangle-alert" }
      : null;
  }
  if (cashDebtOutstanding(order)) return { title: "Review your cash order", body: "Open the cash status for online repayment or Operations’ review. Cash stays unavailable until repayment is confirmed.", tone: "warning", icon: "wallet" };
  // The shop could not take the job, or asked for more time: the order is
  // stopped on the client's decision, so that decision comes before anything
  // the order's state would otherwise ask for.
  // While either one stops the job, nothing else is asked for, the same as a
  // refund: a balance asked of an order with no shop on it is a payment for
  // work nobody is doing.
  const shopChange = shopRecoveryNextAction(order) ?? rescheduleNextAction(order);
  if (shopChange || shopChangeStopsJob(order)) return shopChange;
  if (downpaymentDue(order)) {
    const amount = paymentInstallment(order, "downpayment")?.amountMinor;
    const inFull = paysInFull(order);
    return {
      title: payActionTitle("downpayment", order),
      amountDueMinor: amount ?? undefined,
      body: amount
        ? inFull
          ? `Your supplier accepted at ${formatPhp(order.totalMinor ?? 0)}. Pay it in full by QR; production starts once Operations confirms it.`
          : `Your supplier accepted at ${formatPhp(order.totalMinor ?? 0)} in total. Pay ${formatPhp(amount)} now by QR; production starts once Operations confirms it.`
        : inFull
          ? "Your supplier has accepted and priced the job. Pay it in full by QR to start production."
          : "Your supplier has accepted and priced the job. Pay the downpayment by QR to start production.",
      tone: "warning",
      icon: "wallet",
    };
  }
  if (balanceDue(order)) {
    const amount = paymentInstallment(order, "balance")?.amountMinor;
    if (collectsAtOffice(order)) {
      return {
        title: payActionTitle("balance", order),
        amountDueMinor: amount ?? undefined,
        body: amount
          ? `Settle the last ${formatPhp(amount)} before you come for this. The GRIDGO Office counter releases it once Operations confirms your payment.`
          : "Settle the remaining balance before you come for this. The GRIDGO Office counter releases it once Operations confirms your payment.",
        tone: "warning",
        icon: "wallet",
      };
    }
    return {
      title: payActionTitle("balance", order),
      amountDueMinor: amount ?? undefined,
      body: amount
        ? `Pay the remaining ${formatPhp(amount)} by QR. The rider can hand over your order once Operations confirms it.`
        : "Pay the remaining balance by QR. The rider can hand over your order once Operations confirms it.",
      tone: "warning",
      icon: "wallet",
    };
  }
  // The shop asked to change the job (report F9FCD485): only open while it prints.
  const change = changeNextAction(order);
  if (change) return change;
  if (askedForProofChange(order)) return PROOF_CHANGE_ACTION;
  // Either counter: what the client checks is what they collected.
  if (order.fulfillmentMode === "pickup") return COLLECT_STATE_ACTIONS[order.state] ?? STATE_ACTIONS[order.state] ?? null;
  return deliveryPinNextAction(order) ?? STATE_ACTIONS[order.state] ?? null;
}

/**
 * True when the job is waiting on the client rather than on GRIDGO.
 *
 * Home leads with these. A client who opens the app to find one job needing a
 * proof decision should not have to read past four jobs that are simply on the
 * press to find it.
 */
export function orderNeedsClient(order: Order): boolean {
  // A pricier next shop, or no shop after three, waits on the client's tap (UX review C-09).
  return orderNextAction(order) !== null || expressChoiceWaiting(order);
}

/**
 * What the client is waiting on when there is nothing for them to do.
 * An order screen must never read as an empty shrug.
 */
const WAITING_ON: Record<string, string> = {
  draft: "This request has not been sent yet.",
  cancelled: "This job was cancelled.",
  submitted: "Operations is picking this up for the artwork check.",
  needs_qa: "Operations is checking your artwork against the print specification.",
  approved_for_matching: "Operations is matching this job to a supplier who can print it.",
  supplier_assigned: "The supplier is reviewing the job before they accept it and set the price.",
  awaiting_downpayment: "Your supplier has accepted. The downpayment is next.",
  payment_authorized: "Your downpayment is confirmed. Your supplier starts production next.",
  production: "Your job is on the press.",
  supplier_self_qc: "Your order is being packed. The supplier and rider check it together before pickup.",
  ready_for_dispatch: "The job is packed and waiting for a rider.",
  rider_assigned: "A rider has taken this delivery.",
  picked_up: "The rider has collected your order.",
  out_for_delivery: "Your order is out for delivery.",
  delivered: "Delivered. Operations closes the job once the issue window passes.",
  awaiting_collection: "Your order is waiting at the GRIDGO Office counter.",
  completed: "Job complete. Delivered, closed, and nothing more is needed from you.",
  payout_released: "Job complete. Delivered, closed, and nothing more is needed from you.",
};

/** The travel half of the wait, for a job the client is coming to fetch. */
const COLLECT_WAITING_ON: Record<string, string> = {
  ready_for_dispatch: "The job is packed and waiting for a rider to bring it to the office.",
  rider_assigned: "A rider is collecting this from the shop.",
  picked_up: "The rider has your order and is bringing it to GRIDGO Office.",
  out_for_delivery: "Your order is on its way to GRIDGO Office.",
  delivered: "Collected. Operations closes the job once the issue window passes.",
  completed: "Job complete. Collected, closed, and nothing more is needed from you.",
  payout_released: "Job complete. Collected, closed, and nothing more is needed from you.",
};

/** An Express pickup: ready at the shop, and the client walks over to collect it. */
const SHOP_WAITING_ON: Record<string, string> = {
  ready_for_dispatch: "Your order is ready at the shop. Collect it at the shop's counter.",
  delivered: COLLECT_WAITING_ON.delivered,
  completed: COLLECT_WAITING_ON.completed,
  payout_released: COLLECT_WAITING_ON.payout_released,
};

/** The payment waits, for an order paid in full: one payment, no balance. */
const PAID_IN_FULL_WAITING_ON: Record<string, string> = {
  awaiting_initial_payment: "Your supplier has accepted. Paying in full is next.",
  awaiting_downpayment: "Your supplier has accepted. Paying in full is next.",
  payment_authorized: "Your payment is confirmed. Your supplier starts production next.",
};

/** The order carries its total, and no shop is still being asked for a price on Express. */
function priceIsSet(order: Order): boolean {
  if (orderTotalMinor(order) == null) return false;
  const discussion = order.expressOrder?.priceDiscussion;
  return discussion ? discussion.status === "agreed" : order.expressOrder?.askPrice !== true;
}

export function orderWaitingOn(order: Order, oneOrderEnabled = false): string | null {
  if (order.heldPayment?.status === "disputed") return "Operations is reviewing your report. Payment release is paused.";
  if (order.heldPayment?.status === "refund_pending") return "Open the order to check your refund.";
  if (order.heldPayment?.status === "refunded") return "GRIDGO has completed the refund.";
  // Ahead of the refund hold: GRIDGO raised this refund, the client asked for nothing, nothing is paused.
  const replacementLine = replacementCancelledLine(order);
  if (replacementLine) return replacementLine;
  const blocked = voucherCashBlocked(order);
  if (blocked) return blocked.message;
  if (cashDebtOutstanding(order)) return "Cash is unavailable until Operations confirms online repayment of this order and its delivery fare. Redelivery is at your cost.";
  if (order.refundDisposition === "cancelled") {
    return "This job was cancelled for your refund. Open the refund to see when the money is sent.";
  }
  if (order.refundDisposition === "fulfilled_with_refund") {
    return "This job is closed with a partial refund. Open the refund to see when the money is sent.";
  }
  if (order.refundHold) {
    return "This job is paused while Operations reviews your refund request.";
  }
  // Ahead of the payment check: a multi-shop basket shares one payment, so a
  // cancelled group would otherwise read as waiting on the review its
  // siblings are still in.
  if (order.state === "cancelled") {
    return order.groupLabel
      ? "This part of your order was cancelled. Its share is refunded on its own; the rest of the order carries on."
      : WAITING_ON.cancelled;
  }
  const shopChange = shopRecoveryWaitingOn(order) ?? rescheduleWaitingOn(order) ?? changeWaitingOn(order);
  if (shopChange) return shopChange;
  if (fileChangeOpen(order)) return "Printing waits until your file change is finished.";
  // Ahead of the payment check, so the line under a "Waiting for review" chip
  // says what it is waiting for: GRIDGO opening.
  const reviewWait = orderReviewView(order);
  if (reviewWait) return reviewWaitingLine(reviewWait);
  const underReview = installmentUnderReview(order);
  const inFull = paysInFull(order);
  if (underReview === "downpayment" && inFull) {
    return "We are checking your payment. Operations matches the reference you sent against the GRIDGO wallet by hand, so this is not instant.";
  }
  if (underReview === "downpayment") {
    return "We are checking your downpayment. Operations matches the reference you sent against the GRIDGO wallet by hand, so this is not instant.";
  }
  if (underReview === "balance") {
    return "We are checking your balance payment. Final handover is allowed once Operations confirms it; do not pay again.";
  }
  // Paid, and the file is with GRIDGO before the shop hears of the job (#122).
  if (order.state === "needs_qa" && order.fileCheck?.status === "pending") {
    return FILE_CHECK_AFTER_PAYMENT;
  }
  const agreed = oneOrderEnabled && order.scheduling?.source === "agreement" &&
    (order.state === "supplier_assigned" || order.state === "payment_authorized");
  if (agreed && order.cash?.status === "due" && order.fulfillmentMode !== "pickup") return CASH_TO_RIDER;
  const payment = upfrontPayment(order);
  if (order.state === "payment_authorized" && payment !== "confirmed") return unconfirmedLine(order, payment);
  if (agreed && inFull && isInstallmentConfirmed(paymentInstallment(order, "downpayment"))) {
    return "Your payment is confirmed. The shop starts your job next.";
  }
  if (order.state === "supplier_assigned" && priceIsSet(order)) {
    const checking = "The shop is checking the job before it starts.";
    if (!isInstallmentConfirmed(paymentInstallment(order, "downpayment"))) return checking;
    return `Your ${inFull ? "payment" : "downpayment"} is confirmed. ${checking}`;
  }
  if (collectsAtShop(order) && SHOP_WAITING_ON[order.state]) return SHOP_WAITING_ON[order.state];
  if (collectsAtOffice(order) && COLLECT_WAITING_ON[order.state]) return COLLECT_WAITING_ON[order.state];
  if (inFull && PAID_IN_FULL_WAITING_ON[order.state]) return PAID_IN_FULL_WAITING_ON[order.state];
  return WAITING_ON[order.state] ?? null;
}

/**
 * The most recent note left when the order entered a given state.
 *
 * This is how a rejection reason reaches the client: Operations writes it on
 * the transition, so the correction screen can show why rather than just that.
 */
export function latestNoteForState(
  timeline: { at: string; state: string; note?: string }[] | null | undefined,
  state: string,
): string | null {
  if (!Array.isArray(timeline) || timeline.length === 0) return null;
  for (let index = timeline.length - 1; index >= 0; index -= 1) {
    const entry = timeline[index];
    if (entry.state === state && entry.note?.trim()) return entry.note.trim();
  }
  return null;
}

/**
 * What the client is charged for the items, exactly as the order was written:
 * the saved total less delivery (`orderPrintingMinor`). The shops' figure on
 * its own is what they are paid, and it never reaches the client as a price.
 */
export function orderItemsMinor(
  order: Pick<Order, "subtotalMinor" | "serviceFeeMinor" | "totalMinor" | "deliveryFeeMinor">,
): number | null {
  return orderPrintingMinor(order);
}

/**
 * What the client owes in total, in PHP minor units, or null before a supplier
 * has accepted and the exact price exists. The server's own total when it
 * sends one; otherwise items at GRIDGO's price plus delivery. An applied
 * delivery-pin change moves it (`effectiveTotalMinor`), and so do approved
 * change requests the client paid for (`supplementalTotalMinor`); the receipt
 * keeps the checkout figure.
 */
export function orderTotalMinor(order: Order): number | null {
  const changes = order.supplementalTotalMinor ?? 0;
  if (order.effectiveTotalMinor != null) return order.effectiveTotalMinor + changes;
  if (order.totalMinor != null) return order.totalMinor + changes;
  const items = orderItemsMinor(order);
  if (items == null) return null;
  return items + (order.deliveryFeeMinor ?? 0);
}

/**
 * The estimate, before a supplier has accepted. A range reads as one figure
 * when both ends agree — "₱1,485 – ₱1,485" is a range in name only.
 */
export function formatPriceRange(minMinor: number, maxMinor: number): string {
  if (minMinor === maxMinor) return formatPhp(minMinor);
  return `${formatPhp(minMinor)} – ${formatPhp(maxMinor)}`;
}
