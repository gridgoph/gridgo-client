import { needsClientNow } from "@/lib/actionable";
import { orderNextAction, orderStateMeta } from "@/lib/orderState";
import { OFFER_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";

const confirmed = { payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } } } as never;

// Finding N1: Home's notice and the Orders "needs you" filter read the shop's cancel on an Express job.
it("asks for the refund choice on Home once the receipt is confirmed", () => {
  const order = shopCancelledExpressOrder(undefined, confirmed);
  expect(orderNextAction(order)?.title).toBe("Choose a full refund");
  expect(needsClientNow(order)).toBe(true);
  expect(orderStateMeta(order).label).toBe("Paused");
});

it("asks for the new shop or the refund when GRIDGO found one", () => {
  expect(orderNextAction(shopCancelledExpressOrder(OFFER_RECOVERY, confirmed))?.title).toBe("Choose the new shop or a refund");
});

// gg-e2e-dev-run-e C1: GRIDGO refuses both choices while it still checks the
// receipt, so Home asks for nothing yet and says why.
it("asks for nothing while GRIDGO still checks the receipt", () => {
  const order = shopCancelledExpressOrder(OFFER_RECOVERY);
  expect(orderNextAction(order)).toBeNull();
  expect(orderStateMeta(order).label).toBe("Paused");
});
