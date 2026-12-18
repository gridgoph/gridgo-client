/**
 * An Express pickup that chose cash before cash was closed for vouchers that
 * pay part of the shop's price (gridgo-api `docs/EXPRESS_API.md#voucher-cash-blocked`).
 * The client's cash would not cover the shop's price, so the order cannot be
 * paid at the counter or handed over: GRIDGO opens a recovery and the client
 * closes the order, which gives the voucher back.
 *
 * GRIDGO marks it with one field, `expressOrder.voucherCashBlocked` and
 * `tracker.pickup.voucherCashBlocked`. While it is present every screen shows
 * its message and nothing that invites action: no cash amount, no "I'm on my
 * way", no PIN, no "PIN is being reset", no counter code. The marker is read
 * first, so an order read before the server stopped sending those fields
 * (a cached copy, a slow live update) is still drawn as blocked.
 */
import type { Order, VoucherCashBlockedField } from "@/lib/api";

export type VoucherCashBlocked = {
  reason: string;
  code: string;
  /** `wait_for_gridgo` or `client_closes_order` for the client; an unknown step asks for nothing. */
  nextStep: string;
  /** The shop recovery the client closes the order with; null until GRIDGO opens one. */
  recovery: { id: string; status: string } | null;
  /** GRIDGO's words, ready to show. */
  message: string;
};

/** The client's words when a field arrives without a message (they match GRIDGO's own). */
export const VOUCHER_CASH_BLOCKED_MESSAGES: Record<string, string> = {
  wait_for_gridgo:
    "This voucher pays part of the printing, so this order cannot be paid in cash. Do not go to the shop to pay. GRIDGO will contact you to close the order. Your voucher comes back if it has not expired.",
  client_closes_order:
    "This order cannot be paid in cash because the voucher pays part of the printing. Close the order to get your voucher back if it has not expired. You pay nothing.",
};
const FALLBACK_MESSAGE = VOUCHER_CASH_BLOCKED_MESSAGES.wait_for_gridgo;

/** The chip for a blocked order. */
export const VOUCHER_CASH_BLOCKED_TITLE = "Cannot be paid in cash";
/** The headline over GRIDGO's message. */
export const VOUCHER_CASH_BLOCKED_HEADING = "This order cannot be paid in cash";
/** What the Pay row says instead of a cash amount. */
export const VOUCHER_CASH_BLOCKED_PAY = "Nothing to pay now";
/** The one action a client with an open recovery takes. */
export const VOUCHER_CASH_CLOSE_LABEL = "Close order";

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

function read(raw: unknown): VoucherCashBlocked | null {
  const field = obj(raw) as (Raw & VoucherCashBlockedField) | null;
  if (!field) return null;
  const nextStep = str(field.nextStep) ?? "wait_for_gridgo";
  const recoveryRow = obj(field.recovery);
  const recoveryId = str(recoveryRow?.id);
  return {
    reason: str(field.reason) ?? "voucher_pays_shop",
    code: str(field.code) ?? "express_voucher_cash_unavailable",
    nextStep,
    recovery: recoveryId ? { id: recoveryId, status: str(recoveryRow?.status) ?? "" } : null,
    message: str(field.message) ?? VOUCHER_CASH_BLOCKED_MESSAGES[nextStep] ?? FALLBACK_MESSAGE,
  };
}

type BlockedOrder = Partial<Pick<Order, "state" | "expressOrder">> & { tracker?: unknown };

/**
 * The blocked state of this order, or null. The order's own field wins over
 * the tracker's copy; a cancelled or handed-over order is never blocked.
 */
export function voucherCashBlocked(order: BlockedOrder | null | undefined): VoucherCashBlocked | null {
  if (!order || order.state === "cancelled" || order.expressOrder?.handedOver) return null;
  const own = read(order.expressOrder?.voucherCashBlocked);
  if (own) return own;
  return read(obj(obj(order.tracker)?.pickup)?.voucherCashBlocked);
}

/** The client can close the order now: GRIDGO opened the recovery that closes it. */
export function voucherCashClosable(blocked: VoucherCashBlocked | null): blocked is VoucherCashBlocked & {
  recovery: { id: string; status: string };
} {
  return blocked?.nextStep === "client_closes_order" && blocked.recovery != null;
}

/** What happens next while GRIDGO has not opened the recovery: wait, and do not pay. */
export const VOUCHER_CASH_WAIT_LINE = "Do not go to the shop to pay. GRIDGO will contact you.";
/** What happens next once the client can close the order. */
export const VOUCHER_CASH_CLOSE_LINE = "Open the order to close it. You pay nothing.";
/** The pickup step's name while blocked: the job is printed, but nobody may collect it. */
export const VOUCHER_CASH_ON_HOLD = "On hold";

/** The next step for this blocked state, in a few words. */
export function voucherCashNextLine(blocked: VoucherCashBlocked): string {
  return voucherCashClosable(blocked) ? VOUCHER_CASH_CLOSE_LINE : VOUCHER_CASH_WAIT_LINE;
}

/**
 * The one line every place that would name a payment or a pickup says instead:
 * Orders row, Latest progress, Payment details, the receipt and the tracker.
 * Null when the order is not blocked.
 */
export function voucherCashBlockedLine(order: BlockedOrder | null | undefined): string | null {
  const blocked = voucherCashBlocked(order);
  return blocked ? voucherCashNextLine(blocked) : null;
}

/** History rows that asked the client to pay. While the order is blocked they are past steps. */
const PAYMENT_STEP_STATES = new Set([
  "awaiting_checkout",
  "awaiting_initial_payment",
  "awaiting_downpayment",
]);
/** What a past payment step says under its time while the order cannot be paid in cash. */
export const VOUCHER_CASH_PAST_PAYMENT = "Earlier step. Replaced by the hold: nothing to pay now.";

/**
 * The full history of a blocked order (dev-vouchercash-20261218b): the hold leads as where
 * the order stands, and a step that asked for payment is marked as past. Every row the
 * server sent stays, in its own words. Null when the order is not blocked.
 */
export function voucherCashBlockedHistory(order: BlockedOrder | null | undefined): {
  lead: { title: string; body: string };
  pastNote: (row: { state: string }) => string | null;
} | null {
  const blocked = voucherCashBlocked(order);
  if (!blocked) return null;
  return {
    lead: { title: VOUCHER_CASH_BLOCKED_TITLE, body: voucherCashNextLine(blocked) },
    pastNote: (row) => (PAYMENT_STEP_STATES.has(row.state) ? VOUCHER_CASH_PAST_PAYMENT : null),
  };
}
