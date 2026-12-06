import type { Order, ShopRecovery } from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";

/**
 * The order finding N1 stranded (gg-e2e-dev-run-d): an accept-first Express
 * pick-up whose QR receipt was under the limit, so the shop started printing
 * while GRIDGO checks it, and then the shop cancelled. Shape copied from the
 * order read gridgo-api returned on an isolated rig after `POST /shop-cancel`.
 */
export const NO_MATCH_RECOVERY: ShopRecovery = {
  id: "shop_event_1",
  status: "awaiting_client",
  fault: "shop",
  createdAt: "2026-12-06T16:49:26.018Z",
  refundRequestId: null,
  replacement: null,
  alternatives: [],
  canAccept: false,
  canPickAlternative: false,
  canPayDifference: false,
  canRefund: true,
  topUp: null,
} as unknown as ShopRecovery;

/** The same cancel with a vetted shop on offer at no extra cost. */
export const OFFER_RECOVERY: ShopRecovery = {
  ...NO_MATCH_RECOVERY,
  replacement: { promiseBy: "2026-12-09T04:00:00.000Z", pricing: null },
  canAccept: true,
} as unknown as ShopRecovery;

export function shopCancelledExpressOrder(shopRecovery: ShopRecovery | null = NO_MATCH_RECOVERY): Order {
  return acceptFirstOrder(
    {
      state: "payment_authorized",
      title: "Thesis, 2 pages",
      promiseBy: "2026-12-08T04:56:00.000Z",
      payments: {
        initial: { label: "Full payment", reference: "SAMPLEE2E0607", status: "pending_confirmation", amountMinor: 4350, method: "qr_manual", submittedAt: "2026-12-06T16:49:25.714Z", confirmedAt: null },
      },
      shopRecovery,
    } as Partial<Order>,
    {
      status: "accepted",
      acceptBy: null,
      payment: {
        method: "qr_ph",
        release: { at: "2026-12-06T16:49:25.714Z", kind: "receipt_under_limit", method: "qr_ph" },
        review: null,
        status: "pending_confirmation",
        options: null,
      },
    } as never,
  );
}
