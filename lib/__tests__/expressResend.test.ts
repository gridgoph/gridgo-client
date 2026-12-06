import { acceptFirstStage } from "@/lib/acceptFirst";
import { receiptRejection, rejectionReasonLine, resendClosedWords, resendErrorLine, resendNeedsRead } from "@/lib/expressResend";
import { receiptStillDue } from "@/lib/pickerResume";
import type { ExpressOrder, Order } from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION } from "@/test/acceptFirstFixtures";
import { checkedRejection, REASON, releasedRejection, releasedResent } from "@/test/receiptRejectionFixtures";

// gridgo-api#573: a rejected Express QR receipt, and whether GRIDGO takes a new one.

describe("receiptRejection, instant receipt (the shop was already printing)", () => {
  it.each(["payment_authorized", "production", "supplier_self_qc", "ready_for_dispatch", "awaiting_collection"])(
    "takes a new receipt while %s, with Operations' reason and no time limit",
    (state) => {
      const rejection = receiptRejection(releasedRejection(state), FIXED_NOW, true);
      expect(rejection).toEqual({ mode: "released", status: "send", reason: REASON, payBy: null, lateReceiptSent: false, cancelled: false });
      expect(acceptFirstStage(releasedRejection(state), FIXED_NOW, true)).toBe("resend_receipt");
    },
  );

  it("is being checked once the new receipt is in", () => {
    expect(receiptRejection(releasedResent(), FIXED_NOW, true)?.status).toBe("checking");
    expect(acceptFirstStage(releasedResent(), FIXED_NOW, true)).toBe("resend_checking");
  });

  it("is closed once the order is past handover or cancelled: no form", () => {
    for (const state of ["completed", "picked_up", "cancelled"]) {
      expect(receiptRejection(releasedRejection(state), FIXED_NOW, true)?.status).toBe("closed");
      expect(acceptFirstStage(releasedRejection(state), FIXED_NOW, true)).toBe("resend_closed");
    }
    expect(resendClosedWords(receiptRejection(releasedRejection("cancelled"), FIXED_NOW, true)!).line).toMatch(/cancelled/);
  });

  it("a receipt kept for Operations after the order closed is said as being checked", () => {
    const order = releasedRejection("completed", { lateReceipt: { at: new Date(FIXED_NOW).toISOString(), reason: "order_closed", status: "ops_review" } });
    const rejection = receiptRejection(order, FIXED_NOW, true)!;
    expect(rejection).toMatchObject({ status: "closed", lateReceiptSent: true });
    expect(resendClosedWords(rejection).title).toBe("GRIDGO is checking your receipt");
  });

  it("reads the reason from the installment when the release has none", () => {
    const order = releasedRejection("production", {
      release: { method: "qr_ph", kind: "receipt_under_limit", at: "x", receiptRejected: { at: "2026-12-06T00:00:00.000Z" } },
    });
    expect(receiptRejection(order, FIXED_NOW, true)?.reason).toBe(REASON);
  });

  it("says plainly when Operations gave no reason", () => {
    expect(rejectionReasonLine({ reason: null })).toMatch(/did not give a reason/);
    expect(rejectionReasonLine({ reason: REASON })).toBe(`Reason: ${REASON}`);
  });

  it("is nothing once the payment is confirmed", () => {
    expect(receiptRejection(releasedRejection("production", { status: "confirmed" }), FIXED_NOW, true)).toBeNull();
  });
});

describe("receiptRejection, checked receipt (GRIDGO held the slot)", () => {
  it("takes a new receipt in the reopened window, still the Pay stage", () => {
    const order = checkedRejection();
    const rejection = receiptRejection(order, FIXED_NOW, true)!;
    expect(rejection).toMatchObject({ mode: "checked", status: "send", reason: REASON, payBy: order.expressOrder!.payBy });
    expect(acceptFirstStage(order, FIXED_NOW, true)).toBe("pay");
  });

  it("is expired once GRIDGO's window passed, and when GRIDGO cancels for it", () => {
    expect(receiptRejection(checkedRejection(-1), FIXED_NOW, true)?.status).toBe("expired");
    // Without GRIDGO's time the window stays open until GRIDGO cancels.
    expect(receiptRejection(checkedRejection(-1), FIXED_NOW, false)?.status).toBe("send");
    const order = checkedRejection(-1);
    const cancelled: Order = {
      ...order,
      state: "cancelled",
      expressOrder: { ...(order.expressOrder as ExpressOrder), events: [{ state: "payment_expired", at: "x" } as ExpressOrder["events"][number]] },
    };
    expect(receiptRejection(cancelled, FIXED_NOW, true)?.status).toBe("expired");
    expect(acceptFirstStage(cancelled, FIXED_NOW, true)).toBe("pay_expired");
  });

  it("is nothing on a first payment that was never rejected", () => {
    expect(receiptRejection(acceptedOrder([QR_OPTION]), FIXED_NOW, true)).toBeNull();
  });
});

describe("refusals of a new receipt", () => {
  it("names each in plain words, and reads the order again when it moved on", () => {
    expect(resendErrorLine("express_payment_not_due")).toMatch(/not taking a new receipt/);
    expect(resendErrorLine("payment_reference_already_used")).toBe("That reference was already used on another order.");
    expect(resendErrorLine("something_new")).toBeNull();
    expect(resendNeedsRead("express_payment_not_due")).toBe(true);
    expect(resendNeedsRead("payment_reference_already_used")).toBe(false);
  });
});

it("a picker Android closed behind the new receipt comes back to it", () => {
  expect(receiptStillDue(releasedRejection(), FIXED_NOW, true)).toEqual({ payBy: null });
  expect(receiptStillDue(releasedResent(), FIXED_NOW, true)).toBeNull();
});
