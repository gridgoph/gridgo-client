import { orderStateMeta } from "@/lib/orderState";
import { REFUND_CHOSEN, REFUND_SENT, shopCancelledExpressOrder } from "@/test/expressShopRecovery";

// Review of #562: gridgo-api leaves the fulfilment state as it was when the client takes the shop-cancel
// refund, so the chip must not read it. It reuses the refund's own status labels (lib/refunds.ts).
const held = (recovery: typeof REFUND_CHOSEN, state: string, express = {}) =>
  shopCancelledExpressOrder(recovery, { state, refundHold: recovery.status === "refund_requested" } as never, express);

it.each(["production", "ready_for_dispatch"])("says the refund is requested, not %s", (state) => {
  expect(orderStateMeta(held(REFUND_CHOSEN, state)).label).toBe("Refund requested");
  expect(orderStateMeta(held(REFUND_CHOSEN, state, { status: "accepted" })).label).toBe("Refund requested");
});

it("says the delivery job's refund is requested too", () => {
  expect(orderStateMeta({ ...held(REFUND_CHOSEN, "ready_for_dispatch"), fulfillmentMode: "delivery" }).label).toBe("Refund requested");
});

it.each(["production", "ready_for_dispatch"])("says refunded once it is sent, not %s", (state) => {
  expect(orderStateMeta(held(REFUND_SENT, state)).label).toBe("Refunded");
});

it("keeps the terminal label once GRIDGO cancels the order", () => {
  expect(orderStateMeta(held(REFUND_SENT, "cancelled")).label).toBe("Cancelled");
  expect(orderStateMeta(held(REFUND_CHOSEN, "cancelled")).label).toBe("Cancelled");
});

it("still reads Paused while the client chooses", () => {
  expect(orderStateMeta(shopCancelledExpressOrder(undefined, { state: "ready_for_dispatch" } as never)).label).toBe("Paused");
});
