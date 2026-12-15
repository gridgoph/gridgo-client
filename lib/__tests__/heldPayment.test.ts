import type { HeldPayment } from "@/lib/api";
import { heldPaymentView, shopFailureRefundView } from "@/lib/heldPayment";
import { orderNextAction, orderStateMeta, orderWaitingOn } from "@/lib/orderState";
import { refundEntry } from "@/lib/refunds";
import { refund, refundOrder } from "@/test/refundFixtures";

const payment: HeldPayment = { status: "held", releaseDueAt: null, releasedAt: null, releasedBy: null };
const when = "2026-12-10T03:00:00Z";

it("never infers release from a deadline or a hold from an older order", () => {
  expect(heldPaymentView()).toBeNull();
  expect(heldPaymentView(payment)?.detail).toContain("24 hours");
  expect(heldPaymentView({ ...payment, releaseDueAt: when })?.title).toMatch(/held/);
  expect(heldPaymentView({ ...payment, status: "released", releasedBy: "timer", releasedAt: when })?.detail).toMatch(/ended.*11:00 AM/);
  expect(heldPaymentView({ ...payment, status: "released", releasedBy: "client" })?.detail).toContain("confirmed receipt");
});

it("a dispute replaces the action even if a claim is separately released", () => {
  const order = refundOrder({ state: "issue_window_open", heldPayment: { ...payment, status: "disputed" } });
  expect(orderNextAction(order)).toBeNull();
  expect(orderStateMeta(order).label).toBe("Issue under review");
  expect(orderWaitingOn(order)).toContain("paused");
});

it.each(["released", "refunded"] as const)("does not ask for another check after payment is %s", (status) => {
  const order = refundOrder({ state: "issue_window_open", heldPayment: { ...payment, status } });
  expect(orderNextAction(order)).toBeNull();
});

it("never offers a new refund during receipt reconciliation or after repayment", () => {
  for (const status of ["refund_pending", "refunded"] as const) {
    const order = refundOrder({ heldPayment: { ...payment, status } });
    expect(refundEntry(order, [])).toEqual({ kind: "none" });
    expect(heldPaymentView(order.heldPayment)?.title).toBe(status === "refunded" ? "Refunded" : "Refund pending");
  }
  const order = refundOrder({ heldPayment: { ...payment, status: "refund_pending" } });
  expect(shopFailureRefundView(order, refund())).toBeNull();
  expect(heldPaymentView(order.heldPayment)?.detail).toContain("No transfer");
  expect(refundEntry(order, [refund({ status: "approved" })]).kind).toBe("open");
});
