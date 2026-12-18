import { cashOrderLine, isCashOrder } from "@/lib/cash";
/**
 * The client's acknowledgement receipt, from the invoice snapshot.
 *
 * `GET /orders/:id/invoice` is the authority: print, delivery, the snapshotted
 * fee, the total, and the invoice number. The order adds the payment
 * reference the client typed and the job reference they already know.
 *
 * Client surfaces show GRIDGO printing, then delivery, then total. Printing is
 * the invoice's own `clientItemSubtotalMinor` (gridgo-api#132) — already
 * GRIDGO's figure, never marked up here; an invoice from before that field is
 * read as shop items + the snapshotted fee. The fee is not a third charge.
 */

import type { Basket, BasketGroup, Invoice, InvoiceLine, MatchedOrder, MemberPerkLine, Order, OrderPayments } from "@/lib/api";
import {
  basketGroupDeadlineOf,
  deliveryLabel,
  byDate,
  groupLetter,
  groupSpread,
  receiptGroupStanding,
} from "@/lib/basketGroups";
import { formatPhp } from "@/lib/api";
import { gridgoAmountMinor } from "@/lib/gridgoPrice";
import { orderReference } from "@/lib/orderReference";
import { FULL_PAYMENT_PERCENT, isInstallmentConfirmed, paysInFull } from "@/lib/payment";
import { memberPerkLabel, memberPerkOf } from "@/lib/memberships";
import { organizationDiscountOf } from "@/lib/organization";
import { voucherDiscountOf } from "@/lib/vouchers";
import { VOUCHER_CASH_BLOCKED_TITLE, voucherCashBlockedLine } from "@/lib/voucherCashBlocked";
import { orderPrintingMinor, printingMinor, showsServiceFee } from "@/lib/serviceFee";

export const RECEIPT_HEADLINE = "Order receipt";
export const RECEIPT_BLURB =
  "This is GRIDGO's acknowledgement that the order was placed. It is not a BIR official receipt.";

/** How checkout lands on the receipt so Back cannot reopen the request. */
export const RECEIPT_FROM_CHECKOUT = "checkout";
/**
 * How "Your receipt is ready" opens it — the inbox row or its push. GRIDGO
 * writes that notice once, at checkout, so opening it is the receipt being
 * issued, and it prints the way checkout's does (#229). Order detail's link is
 * the reference copy and stays still.
 */
export const RECEIPT_FROM_NOTICE = "notice";

/** The receipt-ready notice's route, shared by the inbox and the push. */
export function receiptNoticeHref(orderId: string): string {
  return `/order/receipt?orderId=${encodeURIComponent(orderId)}&from=${RECEIPT_FROM_NOTICE}`;
}
export const ORDERS_TAB = "/(tabs)/orders";
export const HOME_TAB = "/(tabs)/home";

type ReceiptLandingRouter = {
  dismissTo: (href: typeof ORDERS_TAB) => void;
  push: (href: {
    pathname: "/order/receipt";
    params: { orderId: string; from: typeof RECEIPT_FROM_CHECKOUT };
  }) => void;
};

/**
 * After place, the request stack is finished work.
 *
 * `replace` only swaps checkout for the receipt, so the header chevron still
 * pops into artwork. Collapse onto Orders first, then push the receipt —
 * Back, the gesture, and the Android arrow all land on the orders tab.
 */
export function openReceiptAfterCheckout(router: ReceiptLandingRouter, orderId: string): void {
  router.dismissTo(ORDERS_TAB);
  router.push({
    pathname: "/order/receipt",
    params: { orderId, from: RECEIPT_FROM_CHECKOUT },
  });
}

/** Only an order that had one carries the discount, so other receipts read as before. */
function discountField(source: {
  organizationDiscountMinor?: number | null;
  voucherDiscountMinor?: number | null;
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
}): Pick<ReceiptMoney, "organizationDiscountMinor" | "voucherDiscountMinor" | "memberPerkMinor" | "memberPerkLabel"> {
  const minor = organizationDiscountOf(source);
  const voucher = voucherDiscountOf(source);
  const perk = memberPerkOf(source);
  return {
    ...(minor ? { organizationDiscountMinor: minor } : {}),
    ...(perk ? { memberPerkMinor: perk, memberPerkLabel: memberPerkLabel(source) } : {}),
    ...(voucher ? { voucherDiscountMinor: voucher } : {}),
  };
}

export function isCheckoutReceipt(from: string | string[] | undefined): boolean {
  return from === RECEIPT_FROM_CHECKOUT;
}

/** Whether this opening of the receipt is its issue, and so prints. */
export function isPrintedReceipt(from: string | string[] | undefined): boolean {
  return from === RECEIPT_FROM_CHECKOUT || from === RECEIPT_FROM_NOTICE;
}

export type ReceiptMoney = {
  printingMinor: number;
  deliveryFeeMinor: number;
  /**
   * A pick-up chosen before matching: `deliveryFeeMinor` is then the hub's
   * pick-up fee (already inside it — never add the two).
   */
  pickup?: boolean;
  /** Withheld on a multi-shop receipt; the fee is inside printing either way. */
  serviceFeeMinor: number | null;
  serviceFeeRateBps: number | null;
  /** An approved organization's discount, already inside `totalMinor` (#166). */
  organizationDiscountMinor?: number;
  /** A GRIDGO-funded voucher, already inside `totalMinor` (gridgo-api#204). */
  voucherDiscountMinor?: number;
  /** A member perk, already inside `totalMinor`, and the membership it came from. */
  memberPerkMinor?: number;
  memberPerkLabel?: string;
  totalMinor: number;
};

export type ReceiptLine = { id: string; name: string; quantity: number; amountLabel: string };

/**
 * One shop group's section of a combined receipt. The figures are the
 * receipt's own and never change; `stopped` is the group's live standing,
 * added by the screen when a group was later cancelled or refunded.
 */
export type ReceiptGroup = {
  orderId: string;
  label: string;
  letter: string;
  /** The date this group was ordered for (gridgo-client#189); null is "no rush". */
  deadline: string | null;
  lines: ReceiptLine[];
  printingMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  /** This group's own organization discount, already out of `totalMinor`. */
  organizationDiscountMinor?: number;
  /** This group's share of the voucher, already out of `totalMinor`. */
  voucherDiscountMinor?: number;
  /** This group's share of the member perk, already out of `totalMinor`. */
  memberPerkMinor?: number;
  memberPerkLabel?: string;
  stopped?: string | null;
  cashLine?: string;
};

/**
 * Where the up-front payment stands. Submitting a reference is not paying:
 * `checking` is the honest state from checkout until Operations confirms it.
 */
/**
 * `voucher`: a whole-order launch voucher settled the up-front payment at
 * checkout (`method: "gridgo_voucher"`). Settled, but never "paid by QR" —
 * no transfer was made.
 */
export type ReceiptPaymentStatus = "confirmed" | "voucher" | "checking" | "none";

const VOUCHER_METHOD = "gridgo_voucher";

export type ReceiptView = {
  invoiceNumber: string;
  orderId: string;
  orderReference: string | null;
  issuedAt: string | null;
  lines: ReceiptLine[];
  /** A section per shop group, on a multi-shop basket's one receipt only. */
  groups?: ReceiptGroup[];
  money: ReceiptMoney;
  paymentReference: string | null;
  /** One transfer covers the whole total; no balance step follows. */
  paidInFull: boolean;
  paymentStatus: ReceiptPaymentStatus;
  /** Cash status stays separate from the digital installment ladder. */
  cashLine?: string;
  /**
   * Cannot be paid in cash (`lib/voucherCashBlocked.ts`): GRIDGO's next step,
   * said in place of every payment line, so the receipt never asks for a QR
   * receipt or cash the client must not send.
   */
  cashBlockedLine?: string;
};

/** The order's blocked line for the receipt, when it has one. */
function cashBlockedPart(order: Order | null | undefined): Pick<ReceiptView, "cashBlockedLine"> {
  const line = voucherCashBlockedLine(order);
  return line ? { cashBlockedLine: line } : {};
}

/** The QR reference the client sent, from either payment half. */
export function paymentReferenceOf(
  payments: OrderPayments | null | undefined,
): string | null {
  if (!payments) return null;
  const initial = payments.initial ?? payments.downpayment;
  const balance = payments.final_online ?? payments.balance;
  const reference = initial?.reference?.trim() || balance?.reference?.trim();
  return reference || null;
}

/** The up-front payment's standing, from either payment half's key. */
export function paymentStatusOf(
  payments: OrderPayments | null | undefined,
): ReceiptPaymentStatus {
  const initial = payments?.initial ?? payments?.downpayment;
  if (!initial) return "none";
  if (isInstallmentConfirmed(initial)) return initial.method === VOUCHER_METHOD ? "voucher" : "confirmed";
  return initial.reference?.trim() || initial.status === "pending_confirmation" ? "checking" : "none";
}

/**
 * Whether the order screen offers its receipt (B2911823). GRIDGO writes the
 * invoice at checkout, so from payment on — at every later status, cancelled
 * and refunded included — the receipt is one tap from the order's heading.
 */
export function receiptEntryShown(order: Pick<Order, "invoiceNumber" | "payments">): boolean {
  return Boolean(order.invoiceNumber?.trim()) || paymentStatusOf(order.payments) !== "none";
}

function invoicePaidInFull(invoice: Invoice): boolean {
  return invoice.paymentPlan?.balanceMinor === 0;
}

/** Printing as the invoice states it: GRIDGO's figure, or items + fee on an older one. */
export function invoicePrintingMinor(
  invoice: Pick<Invoice, "clientItemSubtotalMinor" | "itemSubtotalMinor" | "serviceFeeMinor">,
): number {
  if (Number.isSafeInteger(invoice.clientItemSubtotalMinor)) {
    return invoice.clientItemSubtotalMinor as number;
  }
  return printingMinor(invoice.itemSubtotalMinor ?? 0, invoice.serviceFeeMinor);
}

/** One invoice line at GRIDGO's price: the snapshot's own client amount first. */
function invoiceLineMinor(line: InvoiceLine, serviceFeeRateBps: number | null | undefined): number {
  if (Number.isSafeInteger(line.clientAmountMinor)) return line.clientAmountMinor as number;
  return gridgoAmountMinor(line.amountMinor, serviceFeeRateBps) ?? line.amountMinor ?? 0;
}

function receiptLine(line: InvoiceLine, serviceFeeRateBps: number | null | undefined): ReceiptLine {
  return {
    id: line.id,
    name: line.itemName,
    quantity: line.quantity,
    amountLabel: formatPhp(invoiceLineMinor(line, serviceFeeRateBps)),
  };
}

/** The invoice's own figures: printing, delivery and total, plus its lines. */
function invoiceParts(invoice: Invoice) {
  // Soonest date first, the same order checkout and the order view use.
  const groups = invoice.groups && invoice.groups.length > 1
    ? byDate(invoice.groups, (group) => group.deadline ?? null).map((group): ReceiptGroup => ({
        orderId: group.orderId,
        // "Shop A, delivery 1 of 2" once a shop went out separately (gridgo-api#275).
        label: deliveryLabel(group),
        letter: groupLetter(group.label),
        deadline: group.deadline ?? null,
        lines: group.lines.map((line) => receiptLine(line, invoice.serviceFeeRateBps)),
        printingMinor: group.clientItemSubtotalMinor,
        deliveryFeeMinor: group.deliveryFeeMinor,
        totalMinor: group.totalMinor,
        ...discountField(group),
      }))
    : undefined;
  return {
    invoiceNumber: invoice.invoiceNumber,
    orderId: invoice.orderId,
    orderReference: orderReference(invoice.orderId),
    issuedAt: invoice.issuedAt || null,
    lines: invoice.lines.map((line) => receiptLine(line, invoice.serviceFeeRateBps)),
    ...(groups ? { groups } : {}),
    money: {
      printingMinor: invoicePrintingMinor(invoice),
      deliveryFeeMinor: invoice.deliveryFeeMinor,
      pickup: invoice.pickupFeeMinor != null,
      serviceFeeMinor: invoice.serviceFeeMinor ?? null,
      // A combined receipt names no rate: each group locked its own fee rules.
      serviceFeeRateBps: groups ? null : invoice.serviceFeeRateBps ?? null,
      ...discountField(invoice),
      totalMinor: invoice.totalMinor,
    },
  };
}

/**
 * A combined receipt with each group's live standing beside its section.
 *
 * The receipt is immutable, so its figures stay as they were paid; a group
 * Operations later cancelled or refunded is marked on its own section rather
 * than taken out of the total the client transferred.
 */
export function withGroupStanding(
  view: ReceiptView,
  groups: Pick<BasketGroup, "orderId" | "state" | "deadline" | "order">[],
): ReceiptView {
  if (!view.groups) return view;
  const sections = view.groups.map((section) => {
    const live = groups.find((group) => group.orderId === section.orderId);
    if (!live) return section;
    return {
      ...section,
      // A receipt written before groups carried their own date reads it from the basket.
      deadline: section.deadline ?? live.deadline ?? null,
      stopped: receiptGroupStanding(live),
      ...(live.order && isCashOrder(live.order) ? { cashLine: cashOrderLine(live.order)! } : {}),
    };
  });
  return { ...view, groups: byDate(sections, (section) => section.deadline), ...(view.cashLine ? { cashLine: "Cash on delivery · collected separately for each delivery" } : {}) };
}

/**
 * `withGroupStanding` from a placed basket, each group's date resolved the
 * way the order view resolves it (a group's own, else the basket's one).
 */
export function withBasket(view: ReceiptView, basket: Pick<Basket, "deadline" | "groups">): ReceiptView {
  return withGroupStanding(
    view,
    basket.groups.map((group) => ({ ...group, deadline: basketGroupDeadlineOf(group, basket) })),
  );
}

export function receiptFromInvoice(invoice: Invoice, order?: Order | null): ReceiptView {
  return {
    ...invoiceParts(invoice),
    paymentReference: paymentReferenceOf(order?.payments) ?? null,
    paidInFull: invoicePaidInFull(invoice) || (order ? paysInFull(order) : false),
    paymentStatus: paymentStatusOf(order?.payments),
    ...(invoice.paymentPlan.method === "cash" && invoice.groups?.length ? { cashLine: "Cash on delivery · collected separately for each delivery" } : order && isCashOrder(order) ? { cashLine: cashOrderLine(order)! } : invoice.paymentPlan.method === "cash" ? { cashLine: "Cash on delivery · not collected yet" } : {}),
    ...cashBlockedPart(order),
  };
}

/**
 * The summary checkout already holds the moment the order is placed.
 *
 * `POST /me/carts/:id/checkout` answers with the order and its invoice, and
 * the client has just typed the reference. Building the slip from that answer
 * is what lets it print straight away instead of waiting on two reads for
 * numbers the phone already has. Null when the answer is not a whole invoice.
 */
export function receiptFromCheckout(
  invoice: Invoice | null | undefined,
  order: Pick<MatchedOrder, "id" | "paymentPlan"> | null | undefined,
  reference: string,
): ReceiptView | null {
  if (!invoice || !order || !Array.isArray(invoice.lines) || typeof invoice.totalMinor !== "number") {
    return null;
  }
  const status = order.paymentPlan?.downpaymentStatus;
  const confirmed = status === "confirmed" || status === "legacy_confirmed";
  const byVoucher = confirmed && order.paymentPlan?.downpaymentMethod === VOUCHER_METHOD;
  const cash = order.paymentPlan?.method === "cash" || invoice.paymentPlan.method === "cash";
  const typed = cash ? null : reference.trim() || null;
  return {
    ...invoiceParts(invoice),
    orderId: order.id,
    orderReference: orderReference(order.id),
    paymentReference: typed,
    paidInFull:
      invoicePaidInFull(invoice) ||
      order.paymentPlan?.balanceMinor === 0 ||
      order.paymentPlan?.downpaymentPercent === FULL_PAYMENT_PERCENT,
    ...(cash ? { cashLine: invoice.groups?.length ? "Cash on delivery · collected separately for each delivery" : "Cash on delivery · not collected yet" } : {}),
    paymentStatus: byVoucher ? "voucher" : confirmed ? "confirmed" : typed ? "checking" : "none",
  };
}

/**
 * The slip checkout printed, kept for the receipt screen that opens next.
 *
 * One value, matched by order id, never cleared on read: a StrictMode double
 * mount reads it twice, and the screen's own reads replace it a moment later.
 */
let placedReceipt: ReceiptView | null = null;

export function holdPlacedReceipt(view: ReceiptView | null): void {
  placedReceipt = view;
}

export function placedReceiptFor(orderId: string | null | undefined): ReceiptView | null {
  return orderId && placedReceipt?.orderId === orderId ? placedReceipt : null;
}

/**
 * The one line under the total that says where the money stands.
 *
 * Never "paid" until Operations has confirmed the reference: submitting one
 * is not paying, and the client sits in "being checked" for real.
 */
export function receiptPaymentLine(
  view: Pick<ReceiptView, "paidInFull" | "paymentStatus" | "cashLine" | "cashBlockedLine">,
): string | null {
  if (view.cashBlockedLine) return `${VOUCHER_CASH_BLOCKED_TITLE}. ${view.cashBlockedLine}`;
  if (view.cashLine) return view.cashLine;
  if (view.paymentStatus === "none") return null;
  if (view.paymentStatus === "voucher") {
    return view.paidInFull ? "Covered in full by your voucher" : "Downpayment covered by your voucher";
  }
  if (view.paymentStatus === "confirmed") {
    return view.paidInFull ? "Paid in full by QR" : "Downpayment paid by QR";
  }
  return view.paidInFull
    ? "Sent in full by QR. GRIDGO is checking it."
    : "Downpayment sent by QR. GRIDGO is checking it.";
}

/** "24 Sep 2026, 9:00 AM" in Davao time, whatever zone the phone is in. */
export function receiptDateLabel(at: string | null | undefined): string | null {
  if (!at) return null;
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "Qty 100" — the count on one slip line. */
export function receiptQuantityLabel(quantity: number): string {
  return `Qty ${quantity.toLocaleString("en-PH")}`;
}

/**
 * A receipt built from the order alone, when the invoice snapshot is missing.
 *
 * Older jobs never wrote one. The figures the client is owed still exist on
 * the order, so the screen can show them rather than a dead end.
 */
export function receiptFromOrder(order: Order): ReceiptView | null {
  if (order.totalMinor == null) return null;
  const serviceFeeMinor = order.serviceFeeMinor ?? 0;
  // Unknown stays unknown: a bracket- or Express-priced order snapshots no
  // rate, and a 0 here read "Service fee · 0%" beside a real fee (review B3).
  const serviceFeeRateBps = order.serviceFeeRateBps ?? null;
  const printing = orderPrintingMinor(order);
  if (printing == null) return null;
  return {
    invoiceNumber: order.invoiceNumber ?? "",
    orderId: order.id,
    orderReference: orderReference(order.id),
    issuedAt: order.createdAt,
    lines: order.title
      ? [{ id: order.id, name: order.title, quantity: order.quantity, amountLabel: formatPhp(printing) }]
      : [],
    money: {
      printingMinor: printing,
      deliveryFeeMinor: order.deliveryFeeMinor ?? 0,
      pickup: order.fulfillmentMode === "pickup",
      serviceFeeMinor,
      serviceFeeRateBps,
      ...discountField(order),
      totalMinor: order.totalMinor,
    },
    paymentReference: paymentReferenceOf(order.payments),
    paidInFull: paysInFull(order),
    paymentStatus: paymentStatusOf(order.payments),
    ...(isCashOrder(order) ? { cashLine: cashOrderLine(order)! } : {}),
    ...cashBlockedPart(order),
  };
}

/**
 * The fulfilment row: Delivery, or the hub's pick-up fee on a pick-up order
 * that carries one. Nothing charged reads as collecting, never ₱0.00.
 */
export function receiptFulfilmentRow(
  money: Pick<ReceiptMoney, "deliveryFeeMinor" | "pickup">,
  /**
   * Groups on a multi-group receipt (or their count): a pick-up fee is still
   * charged once, and delivery is one per shop delivery.
   */
  groups: number | readonly { label: string; deadline: string | null }[] = 0,
): { label: string; value: string } {
  const groupCount = typeof groups === "number" ? groups : groups.length;
  const dates = typeof groups === "number" ? 1 : groupSpread(groups).dates;
  const label = money.pickup && money.deliveryFeeMinor > 0
    ? groupCount > 1 ? "Pick-up fee, once per order" : "Pick-up fee"
    : groupCount > 1
      ? dates > 1 ? `Delivery · ${groupCount} deliveries` : `Delivery · ${groupCount} shops`
      : "Delivery";
  return {
    label,
    value: money.deliveryFeeMinor === 0 ? "None — you collect" : formatPhp(money.deliveryFeeMinor),
  };
}

export function receiptShowsFee(money: Pick<ReceiptMoney, "serviceFeeMinor" | "serviceFeeRateBps">): boolean {
  return showsServiceFee(money);
}
