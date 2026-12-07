import { needsClientNow } from "@/lib/actionable";
import { orderNextAction, orderStateMeta } from "@/lib/orderState";
import { OFFER_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";

// Finding N1: Home's notice and the Orders "needs you" filter read the shop's cancel on an Express job.
it("asks for the refund choice on Home, ahead of the receipt being checked", () => {
  const order = shopCancelledExpressOrder();
  expect(orderNextAction(order)?.title).toBe("Choose a full refund");
  expect(needsClientNow(order)).toBe(true);
  expect(orderStateMeta(order).label).toBe("Paused");
});

it("asks for the new shop or the refund when GRIDGO found one", () => {
  expect(orderNextAction(shopCancelledExpressOrder(OFFER_RECOVERY))?.title).toBe("Choose the new shop or a refund");
});
