import type { Order } from "@/lib/api";
import { pinOrder, pinTracker } from "@/test/acceptFirstFixtures";

export const WAIT_MESSAGE =
  "This voucher pays part of the printing, so this order cannot be paid in cash. Do not go to the shop to pay. GRIDGO will contact you to close the order. Your voucher comes back if it has not expired.";
export const CLOSE_MESSAGE =
  "This order cannot be paid in cash because the voucher pays part of the printing. Close the order to get your voucher back if it has not expired. You pay nothing.";

export function blockedField(nextStep: "wait_for_gridgo" | "client_closes_order" = "wait_for_gridgo") {
  const recovery = nextStep === "client_closes_order" ? { id: "recovery_1", status: "awaiting_client" } : null;
  return {
    reason: "voucher_pays_shop",
    code: "express_voucher_cash_unavailable",
    nextStep,
    recovery,
    message: nextStep === "client_closes_order" ? CLOSE_MESSAGE : WAIT_MESSAGE,
  };
}

/**
 * Astra's order (18 Dec): Express pickup, cash at pickup chosen before cash closed for a
 * voucher that pays part of the shop's price, now ready. `stale` keeps the cash, on-the-way
 * and PIN fields a copy read before the API stopped sending them still carries.
 */
export function blockedOrder({
  pin = false,
  stale = true,
  nextStep = "wait_for_gridgo",
  where = "both",
  overrides = {},
}: {
  pin?: boolean;
  stale?: boolean;
  nextStep?: "wait_for_gridgo" | "client_closes_order";
  where?: "both" | "order" | "tracker";
  overrides?: Partial<Order>;
} = {}): Order {
  const field = blockedField(nextStep);
  const onMyWay = { at: new Date().toISOString(), walkMinutes: 6 };
  return pinOrder(
    {
      status: "ready",
      ...(where === "tracker" ? {} : { voucherCashBlocked: field }),
      ...(stale
        ? {
            payment: { method: "cash_at_pickup", release: null, review: null, status: "not_submitted", options: null },
            pickupCode: "012345",
            ...(pin ? { onMyWay, pickupPinIssued: true, pickupPin: "482917" } : {}),
          }
        : {
            payment: { method: null, release: null, review: null, status: "not_submitted", options: null },
            onMyWay: null,
            pickupPinIssued: false,
          }),
    } as Parameters<typeof pinOrder>[0],
    {
      state: "ready_for_dispatch",
      paymentStatus: "cash_due",
      tracker: pinTracker({
        status: "ready",
        steps: [
          { key: "sent", status: "done", at: new Date(Date.now() - 3_600_000).toISOString() },
          { key: "accepted", status: "done", at: new Date(Date.now() - 3_500_000).toISOString() },
          { key: "printing", status: "done", at: new Date(Date.now() - 3_000_000).toISOString() },
          { key: "ready", status: "current", at: new Date(Date.now() - 600_000).toISOString() },
          { key: "picked_up", status: "upcoming", at: null },
        ],
        pickup: {
          handover: "on_my_way_pin",
          onMyWayAvailable: stale,
          onMyWayAt: stale && pin ? onMyWay.at : null,
          walkMinutes: stale && pin ? 6 : null,
          ...(where === "order" ? {} : { voucherCashBlocked: field }),
        },
        quickMessages: [{ code: "there_in_10", text: "I'll be there in 10 mins" }],
      }),
      ...overrides,
    },
  );
}
