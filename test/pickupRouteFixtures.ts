import type { Order } from "@/lib/api";
import { pinOrder, pinTracker } from "@/test/acceptFirstFixtures";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

/**
 * The history as an API from before the route-aware notes sends it: every
 * Express order is on the newer shop handover, so its ready step read
 * "Ready for rider pickup" (QA dev-voucherhistory-20261218).
 */
const RIDER_NOTE_HISTORY = [
  { at: ago(3_600_000), state: "supplier_assigned", note: "Print shop assigned" },
  { at: ago(3_500_000), state: "awaiting_initial_payment", note: "Waiting for payment" },
  { at: ago(3_000_000), state: "payment_authorized", note: "Ready for production" },
  { at: ago(2_000_000), state: "production", note: "In production" },
  { at: ago(600_000), state: "ready_for_dispatch", note: "Ready for rider pickup" },
];

/** A ready Express pickup, the way Astra opened it: not blocked, history open. */
export function readyPickup(express: Record<string, unknown>, overrides: Partial<Order> = {}): Order {
  return pinOrder(
    { status: "ready", pickupPinIssued: false, onMyWay: null, ...express } as Parameters<typeof pinOrder>[0],
    {
      state: "ready_for_dispatch",
      shopName: "Bajada Print Hub",
      invoiceNumber: "INV-2026-0042",
      productionProgress: {},
      timeline: RIDER_NOTE_HISTORY,
      tracker: pinTracker({
        status: "ready",
        steps: [
          { key: "sent", status: "done", at: ago(3_600_000) },
          { key: "accepted", status: "done", at: ago(3_500_000) },
          { key: "printing", status: "done", at: ago(2_000_000) },
          { key: "ready", status: "current", at: ago(600_000) },
          { key: "picked_up", status: "upcoming", at: null },
        ],
        pickup: { handover: "on_my_way_pin", onMyWayAvailable: true, onMyWayAt: null, walkMinutes: null },
      }),
      ...overrides,
    } as Partial<Order>,
  );
}

const cashPayment = { method: "cash_at_pickup", release: null, review: null, status: "not_submitted", options: null };
export const EXPRESS_PICKUPS: [string, () => Order][] = [
  ["plain cash", () => readyPickup({ payment: cashPayment }, { paymentStatus: "cash_due", totalMinor: 4350 })],
  [
    "a fee-only voucher",
    () =>
      readyPickup(
        { payment: cashPayment },
        { paymentStatus: "cash_due", totalMinor: 3600, voucherDiscountMinor: 750 } as Partial<Order>,
      ),
  ],
  [
    "QR",
    () =>
      readyPickup(
        { payment: { method: "qr_ph", release: { at: ago(3_000_000) }, review: null, status: "pending_confirmation", options: null } },
        { paymentStatus: "initial_payment_pending", totalMinor: 4350 },
      ),
  ],
];

