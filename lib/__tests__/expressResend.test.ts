import { acceptFirstStage, qrReleaseLine, rerouteErrorLine } from "@/lib/acceptFirst";
import { ApiError } from "@/lib/api";
import { expressView } from "@/lib/expressOrder";
import { expressPaymentEntry, receiptOutcome, receiptRefusal, receiptRejection, rejectionReasonLine, resendClosedWords, resendWaitLine } from "@/lib/expressResend";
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
      expect(rejection).toMatchObject({ mode: "released", status: "send", reason: REASON, payBy: null, lateReceiptSent: false, cancelled: false });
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
    expect(resendClosedWords(rejection).title).toBe("GRIDGO is checking the receipt you sent");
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

describe("refusals of a new receipt (review finding 1)", () => {
  it("never says nothing was charged or that the payment is in", () => {
    for (const code of ["express_payment_expired", "express_payment_not_due", "express_late_receipt_pending", "express_qr_unavailable", "new_code"]) {
      expect(receiptRefusal(code).line).not.toMatch(/Nothing was charged|already in/);
    }
    expect(receiptRefusal("express_payment_expired")).toEqual({ line: expect.stringMatching(/ran out.*message GRIDGO/), expired: true });
    expect(receiptRefusal("express_payment_not_due").line).toMatch(/moved on/);
    expect(receiptRefusal("express_late_receipt_pending").line).toMatch(/moved on/);
  });

  it("explains the file-change rule instead of try again (finding 3)", () => {
    expect(receiptRefusal("express_file_replacement_acknowledgement_required").line).toMatch(/Tick the rule/);
  });
});

describe("what the client can see of the server's rules (finding 6)", () => {
  it("a release whose rejection does not match the installment's takes no receipt", () => {
    const order = releasedRejection("production");
    const mismatched = { ...order, payments: { initial: { ...order.payments!.initial!, rejectedAt: "2026-12-01T00:00:00.000Z" } } } as Order;
    expect(receiptRejection(mismatched, FIXED_NOW, true)?.status).toBe("unavailable");
    expect(acceptFirstStage(mismatched, FIXED_NOW, true)).toBe("resend_closed");
  });

  it("a checked rejection with a receipt already kept for Operations says so, from the server's field", () => {
    const order = checkedRejection(-1);
    const kept: Order = {
      ...order,
      state: "cancelled",
      expressOrder: { ...(order.expressOrder as ExpressOrder), payment: { ...order.expressOrder!.payment!, lateReceipt: { at: "x", reason: "expired", status: "ops_review" } } },
    };
    const rejection = receiptRejection(kept, FIXED_NOW, true)!;
    expect(rejection).toMatchObject({ status: "closed", lateReceiptSent: true });
    expect(resendClosedWords(rejection).title).toBe("GRIDGO is checking the receipt you sent");
  });

  it("an elapsed deadline says nothing about the shop's slot or a cancellation GRIDGO has not made", () => {
    const words = resendClosedWords(receiptRejection(checkedRejection(-1), FIXED_NOW, true)!);
    expect(words.line).not.toMatch(/slot|closed|cancel/i);
  });

  it("the wait line follows the order's state", () => {
    expect(resendWaitLine({ state: "production", fulfillmentMode: "pickup" })).toBe("The shop is working on it. Pickup waits until GRIDGO confirms your payment.");
    expect(resendWaitLine({ state: "awaiting_collection", fulfillmentMode: "pickup" })).toBe("It is ready. Pickup waits until GRIDGO confirms your payment.");
    expect(resendWaitLine({ state: "ready_for_dispatch", fulfillmentMode: "delivery" })).toBe("It is ready. Delivery waits until GRIDGO confirms your payment.");
  });
});

describe("the order screen's accept-first payment (finding 4)", () => {
  it("is the resend, the expired state, or the Express screen: never the ordinary form", () => {
    expect(expressPaymentEntry(checkedRejection(), FIXED_NOW, true)?.kind).toBe("resend");
    expect(expressPaymentEntry(checkedRejection(-1), FIXED_NOW, true)?.kind).toBe("expired");
    expect(expressPaymentEntry(releasedRejection("completed"), FIXED_NOW, true)?.kind).toBe("closed");
    expect(expressPaymentEntry(acceptedOrder([QR_OPTION]), FIXED_NOW, true)).toEqual({ kind: "pay" });
    expect(expressPaymentEntry(releasedResent(), FIXED_NOW, true)).toBeNull();
  });
});

it("the printing line follows GRIDGO's shopStartsOnReceipt, not a threshold (finding 5)", () => {
  expect(qrReleaseLine({ ...QR_OPTION, shopStartsOnReceipt: false, reviewMinutes: 3 }, 100)).toBe("GRIDGO checks it within 3 min before printing.");
  expect(qrReleaseLine({ ...QR_OPTION, shopStartsOnReceipt: false, confirmation: "gateway" }, 100)).toMatch(/GRIDGO checks it/);
});

it("a picker Android closed behind the new receipt comes back to it", () => {
  expect(receiptStillDue(releasedRejection(), FIXED_NOW, true)).toEqual({ payBy: null });
  expect(receiptStillDue(releasedResent(), FIXED_NOW, true)).toBeNull();
});

describe("confirmation round: only a known 4xx is a refusal (finding 1)", () => {
  it("a 5xx, a timeout, a dropped connection, an unreadable body or an unknown code is unknown", () => {
    const timeout = Object.assign(new Error("GRIDGO did not answer."), { name: "TimeoutError" });
    for (const failure of [
      new ApiError(502, { error: "express_payment_expired" }),
      new ApiError(500, null),
      new ApiError(503, "<html>Bad gateway</html>"),
      new ApiError(409, "not json"),
      new ApiError(409, { error: "something_new" }),
      timeout,
      new TypeError("Network request failed"),
    ]) {
      expect(receiptOutcome(failure)).toEqual({ kind: "uncertain" });
    }
    expect(receiptOutcome(new ApiError(409, { error: "express_payment_expired" }))).toEqual({ kind: "refused", code: "express_payment_expired" });
  });

  it("no first-payment refusal claims nothing was charged or that the payment is in", () => {
    for (const code of ["express_payment_expired", "express_payment_not_due", "express_cancel_unavailable"]) {
      expect(rerouteErrorLine(code)).not.toMatch(/Nothing was charged|already in/);
    }
  });
});

describe("confirmation round: a kept receipt outranks everything (finding 6)", () => {
  const kept = (order: Order, patch: Partial<Order> = {}): Order => {
    const express = order.expressOrder as ExpressOrder;
    return { ...order, ...patch, expressOrder: { ...express, payment: { ...express.payment!, lateReceipt: { at: "x", reason: "expired", status: "ops_review" } } } };
  };
  const unrejected = (order: Order): Order => ({ ...order, payments: { initial: { ...order.payments!.initial!, rejectedAt: null, rejectionReason: null } } });

  it("on an unswept expired checked order, with or without GRIDGO's time", () => {
    const order = kept(unrejected(checkedRejection(-60)));
    expect(acceptFirstStage(order, FIXED_NOW, true)).toBe("receipt_kept");
    expect(acceptFirstStage(order, FIXED_NOW, false)).toBe("receipt_kept");
    expect(expressPaymentEntry(order, FIXED_NOW, false)).toEqual({ kind: "kept" });
  });

  it("on a cancelled attempt: never the ordinary cancelled screen's nothing charged", () => {
    const order = kept(unrejected(checkedRejection()), { state: "cancelled" });
    const cancelled = { ...order, expressOrder: { ...order.expressOrder!, status: "cancelled" } } as Order;
    expect(acceptFirstStage(cancelled, FIXED_NOW, true)).toBe("receipt_kept");
    expect(expressView(cancelled, null, FIXED_NOW).line).not.toMatch(/Nothing was charged/);
  });

  it("the ordinary cancelled screen says nothing was charged only when no payment was ever started", () => {
    const rejected = { ...checkedRejection(), state: "cancelled" } as Order;
    expect(expressView({ ...rejected, expressOrder: { ...rejected.expressOrder!, status: "cancelled" } }, null, FIXED_NOW).line).not.toMatch(/Nothing was charged/);
    const never = { ...unrejected(checkedRejection()), state: "cancelled" } as Order;
    const quiet = { ...never, expressOrder: { ...never.expressOrder!, status: "cancelled", payment: { ...never.expressOrder!.payment!, method: null, status: null, options: null } } } as Order;
    expect(expressView(quiet, null, FIXED_NOW).line).toBe("Nothing was charged.");
  });
});

describe("closing review: a started payment and a moved attempt (1b, 6)", () => {
  const cancelledWith = (payment: Partial<NonNullable<ExpressOrder["payment"]>>): Order => {
    const order = { ...checkedRejection(), state: "cancelled" } as Order;
    return {
      ...order,
      payments: { initial: { ...order.payments!.initial!, rejectedAt: null, rejectionReason: null } },
      expressOrder: { ...order.expressOrder!, status: "cancelled", payment: { ...order.expressOrder!.payment!, method: null, status: null, options: null, ...payment } },
    } as Order;
  };

  it("a cancelled order whose payment was started never says nothing was charged", () => {
    const started = cancelledWith({ start: { method: "qr_ph", at: "2026-12-06T00:00:00.000Z" } } as Partial<NonNullable<ExpressOrder["payment"]>>);
    expect(expressView(started, null, FIXED_NOW).line).toBe("This order was cancelled. If you already paid, message GRIDGO with your receipt.");
  });

  it("a cancelled order with no payment ever started keeps its wording", () => {
    expect(expressView(cancelledWith({ start: null } as Partial<NonNullable<ExpressOrder["payment"]>>), null, FIXED_NOW).line).toBe("Nothing was charged.");
  });

  it("a kept receipt on a moved attempt is shown before following the move, here and on full details", () => {
    const order = cancelledWith({ lateReceipt: { at: "x", reason: "cancelled", status: "ops_review" } });
    const moved = {
      ...order,
      expressOrder: { ...order.expressOrder!, status: "moved", request: { ...order.expressOrder!.request!, nextOrderId: "order_2" } },
    } as Order;
    expect(acceptFirstStage(moved, FIXED_NOW, true)).toBe("receipt_kept");
    expect(expressPaymentEntry(moved, FIXED_NOW, true)).toEqual({ kind: "kept" });
  });
});
