import type { ExpressOrder, Order, PaymentInstallment } from "@/lib/api";
import { acceptedOrder, acceptFirstOrder, FIXED_NOW, QR_OPTION } from "@/test/acceptFirstFixtures";

/**
 * Orders as gridgo-api stores them after Operations rejects an accept-first
 * receipt (gridgo-api#573). Invented sample data only.
 */
const at = (seconds: number) => new Date(FIXED_NOW + seconds * 1000).toISOString();
export const REJECTED_AT = at(-600);
export const REASON = "The amount on the receipt is ₱40.00, not ₱43.50.";

function installment(patch: Partial<PaymentInstallment> = {}): PaymentInstallment {
  return {
    amountMinor: 4350,
    method: "qr_manual",
    status: "not_submitted",
    reference: null,
    submittedAt: null,
    confirmedAt: null,
    rejectedAt: REJECTED_AT,
    rejectionReason: REASON,
    ...patch,
  } as PaymentInstallment;
}

/**
 * Instant receipt: the shop was already printing. The order keeps its state,
 * the payment is emptied and the release records the rejection.
 */
export function releasedRejection(
  state = "production",
  payment: Partial<NonNullable<ExpressOrder["payment"]>> = {},
  overrides: Partial<Order> = {},
): Order {
  return acceptFirstOrder(
    { state, payments: { initial: installment() }, ...overrides },
    {
      status: state === "ready_for_dispatch" || state === "awaiting_collection" ? "ready" : "printing",
      acceptBy: null,
      payBy: at(-1200),
      payment: {
        method: "qr_ph",
        release: { method: "qr_ph", kind: "receipt_under_limit", at: at(-1200), receiptRejected: { at: REJECTED_AT, reason: REASON } },
        review: null,
        status: "not_submitted",
        options: null,
        lateReceipt: null,
        ...payment,
      },
    },
  );
}

/** The new receipt after an instant rejection, now with Operations. */
export function releasedResent(): Order {
  return releasedRejection("production", {
    status: "pending_confirmation",
    release: { method: "qr_ph", kind: "receipt_under_limit", at: at(-1200), receiptRejected: { at: REJECTED_AT, reason: REASON, resubmittedAt: at(-5) } },
  }, { payments: { initial: installment({ status: "pending_confirmation", reference: "1234567890", rejectedAt: null, rejectionReason: null }) } });
}

/**
 * Checked receipt: GRIDGO was checking it and the shop held the slot. The
 * order is back to awaiting payment with a fresh five-minute window, QR only.
 */
export function checkedRejection(payBySeconds = 292): Order {
  const order = acceptedOrder(
    [{ method: "cash_at_pickup", available: false, reason: "receipt_review_required" }, { ...QR_OPTION, shopStartsOnReceipt: false, reviewMinutes: 3 }],
    {},
    { payments: { initial: installment() } },
  );
  const express = order.expressOrder as ExpressOrder;
  const payBy = at(payBySeconds);
  return {
    ...order,
    expressOrder: { ...express, payBy, payment: { ...express.payment!, options: { ...express.payment!.options!, payBy, defaultMethod: "qr_ph" } } },
  };
}
