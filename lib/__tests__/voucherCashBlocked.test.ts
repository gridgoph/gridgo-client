import { counterPay, onMyWayErrorLine, pinStage, trackerOf } from "@/lib/orderTracker";
import { orderNextAction, orderPaymentLabel, orderStateMeta, orderWaitingOn } from "@/lib/orderState";
import {
  voucherCashBlocked,
  voucherCashBlockedLine,
  voucherCashClosable,
  VOUCHER_CASH_BLOCKED_MESSAGES,
} from "@/lib/voucherCashBlocked";
import { blockedField, blockedOrder, CLOSE_MESSAGE, WAIT_MESSAGE } from "@/test/voucherCashBlockedFixtures";

describe("voucherCashBlocked", () => {
  it("reads the order's field, then the tracker's copy", () => {
    expect(voucherCashBlocked(blockedOrder({ where: "order" }))).toEqual({ ...blockedField(), message: WAIT_MESSAGE });
    expect(voucherCashBlocked(blockedOrder({ where: "tracker" }))?.nextStep).toBe("wait_for_gridgo");
  });

  it("is absent on an ordinary order, a cancelled one and a handed-over one", () => {
    const order = blockedOrder();
    expect(voucherCashBlocked({ ...order, expressOrder: { ...order.expressOrder!, voucherCashBlocked: null }, tracker: undefined })).toBeNull();
    expect(voucherCashBlocked({ ...order, state: "cancelled" })).toBeNull();
    expect(
      voucherCashBlocked({ ...order, expressOrder: { ...order.expressOrder!, handedOver: { at: "2026-12-18T00:00:00Z", method: "pin", cashReceived: false } } }),
    ).toBeNull();
  });

  it("keeps GRIDGO's words, and has its own when none came", () => {
    const order = blockedOrder({ where: "order" });
    const bare = { ...order, expressOrder: { ...order.expressOrder!, voucherCashBlocked: { nextStep: "client_closes_order", recovery: { id: "r1", status: "awaiting_client" } } } };
    expect(voucherCashBlocked(bare)?.message).toBe(VOUCHER_CASH_BLOCKED_MESSAGES.client_closes_order);
    // A step this build does not know asks for nothing.
    const odd = { ...order, expressOrder: { ...order.expressOrder!, voucherCashBlocked: { nextStep: "something_new" } } };
    expect(voucherCashBlocked(odd)?.message).toBe(WAIT_MESSAGE);
    expect(voucherCashClosable(voucherCashBlocked(odd))).toBe(false);
  });

  it("offers closing only with an open recovery", () => {
    expect(voucherCashClosable(voucherCashBlocked(blockedOrder()))).toBe(false);
    const closing = voucherCashBlocked(blockedOrder({ nextStep: "client_closes_order" }));
    expect(voucherCashClosable(closing)).toBe(true);
    expect(closing?.recovery).toEqual({ id: "recovery_1", status: "awaiting_client" });
    const noRecovery = { ...blockedField("client_closes_order"), recovery: null };
    const order = blockedOrder({ where: "order" });
    expect(voucherCashClosable(voucherCashBlocked({ ...order, expressOrder: { ...order.expressOrder!, voucherCashBlocked: noRecovery } }))).toBe(false);
  });
});

describe("the pickup with a blocked order", () => {
  for (const pin of [false, true]) {
    it(`asks for no cash, tap or PIN, ${pin ? "with" : "without"} an earlier PIN on a stale copy`, () => {
      const order = blockedOrder({ pin });
      expect(pinStage(order)).toBe("other");
      expect(counterPay(order)).toEqual({ label: "Pay", value: "Nothing to pay now", summary: "Nothing to pay now", cash: false, paid: false });
      const pickup = trackerOf(order)?.pickup;
      expect(pickup?.onMyWayAvailable).toBe(false);
      expect([pickup?.onMyWayAt, pickup?.walkMinutes]).toEqual([null, null]);
      expect(pickup?.voucherCashBlocked?.message).toBe(WAIT_MESSAGE);
    });
  }

  it("explains the API's refusal of a stale on-my-way tap", () => {
    expect(onMyWayErrorLine("express_voucher_cash_unavailable")).toMatch(/cannot be paid in cash/);
  });
});

describe("the order list and Home", () => {
  it("chips the order instead of Ready for pickup and says nothing about cash due", () => {
    const order = blockedOrder();
    expect(orderStateMeta(order)).toEqual({ label: "Cannot be paid in cash", tone: "warning", icon: "triangle-alert" });
    expect(orderPaymentLabel(order)).toBe("Nothing to pay now");
    expect(orderWaitingOn(order)).toBe(WAIT_MESSAGE);
    expect(orderNextAction(order)).toBeNull();
    expect(voucherCashBlockedLine(order)).toBe("Do not go to the shop to pay. GRIDGO will contact you.");
  });

  it("asks to close the order once GRIDGO opened the recovery, ahead of the recovery's own choice", () => {
    const order = blockedOrder({
      nextStep: "client_closes_order",
      overrides: {
        shopRecovery: {
          id: "recovery_1", status: "awaiting_client", fault: "gridgo", createdAt: "2026-12-18T00:00:00Z",
          refundRequestId: null, replacement: null, canAccept: false, canRefund: true,
        },
      },
    });
    expect(orderStateMeta(order).label).toBe("Cannot be paid in cash");
    expect(orderNextAction(order)).toEqual({ title: "Close this order", body: CLOSE_MESSAGE, tone: "warning", icon: "triangle-alert" });
    expect(voucherCashBlockedLine(order)).toBe("Open the order to close it. You pay nothing.");
  });
});
