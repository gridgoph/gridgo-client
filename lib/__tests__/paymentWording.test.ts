import type { AcknowledgementReceiptPayment, Order } from "@/lib/api";
import { receiptPaidWords } from "@/lib/acknowledgementReceipt";
import { paymentStatusLabel } from "@/lib/copy";
import { orderPaymentLabel } from "@/lib/orderState";
import { afterPayCopy } from "@/lib/payment";

const paid = (over: Partial<AcknowledgementReceiptPayment> = {}): AcknowledgementReceiptPayment => ({
  code: "initial", type: "digital", method: "qr_manual", reference: "QR-1", amountMinor: 10350, amountReceivedMinor: null, changeMinor: null, ...over,
});
const cash = paid({ type: "cash", method: "cash", reference: null, amountReceivedMinor: 10350, changeMinor: 0 });
const order = (over: object): Order => ({ state: "payment_authorized", fulfillmentMode: "pickup", balanceMinor: 0, ...over }) as Order;

describe("a regular order with installment data and no payment summary", () => {
  it.each([
    ["pending_confirmation", "not_required", "Payment being checked"],
    ["pending_confirmation", "not_submitted", "Downpayment being checked"],
    ["confirmed", "not_required", "Paid in full"],
    ["confirmed", "not_submitted", "Downpayment confirmed"],
    ["confirmed", "pending_confirmation", "Balance being checked"],
    ["confirmed", "confirmed", "Paid in full"],
    ["rejected", "not_submitted", "Payment not confirmed"],
  ])("reads initial %s and final %s as %s", (initial, final, label) => {
    expect(orderPaymentLabel(order({
      balanceMinor: final === "not_required" ? 0 : 500,
      payments: { initial: { status: initial, amountMinor: 1500 }, final_online: { status: final } },
    }))).toBe(label);
  });
  it("makes no payment claim from a legacy fulfillment state alone", () => {
    expect(orderPaymentLabel(order({}))).toBe("");
    expect(orderPaymentLabel(order({ state: "initial_payment_review" }))).toBe("Payment being checked");
  });
});

describe("what the acknowledgement receipt says was paid", () => {
  const online = { listed: "what you paid at checkout", closing: "Paid at checkout. There is nothing to pay the rider." };

  it("keeps the checkout words for an order paid online", () => {
    expect(receiptPaidWords([paid()], null)).toEqual(online);
    expect(receiptPaidWords([paid({ method: "gridgo_voucher", type: "unknown" })], order({}))).toEqual(online);
  });

  it("says a collected cash order was paid to the rider, with or without the order", () => {
    const words = { listed: "what you paid the rider in cash", closing: "Paid in cash to the rider. There is nothing more to pay the rider." };
    expect(receiptPaidWords([cash], order({ cash: { method: "cash", status: "collected" } }))).toEqual(words);
    expect(receiptPaidWords([cash], null)).toEqual(words);
  });

  it("says a missed cash delivery was repaid online, never at checkout or to the rider", () => {
    const words = { listed: "what you paid online", closing: "Paid online after a missed delivery. There is nothing to pay the rider." };
    expect(receiptPaidWords([paid()], order({ cash: { method: "cash", status: "no_show_repaid" } }))).toEqual(words);
    // The server says `cancelled` over the repayment, and a free redelivery leaves no row of its own.
    expect(receiptPaidWords([paid()], order({ state: "cancelled", cash: { method: "cash", status: "cancelled" } }))).toEqual(words);
    expect(receiptPaidWords([paid(), paid({ code: "redelivery", amountMinor: 5000 })], null)).toEqual(words);
  });

  it("claims neither for a receipt that mixes cash and online", () => {
    expect(receiptPaidWords([paid(), { ...cash, code: "final_cash" }], null)).toEqual({
      listed: "what you paid",
      closing: "Paid in full. There is nothing more to pay the rider.",
    });
  });
});

describe("payment status labels", () => {
  it.each([
    ["cash_due", "Cash not paid yet"],
    ["initial_payment_pending", "Downpayment being checked"],
    ["initial_payment_confirmed", "Downpayment confirmed"],
    ["final_online_pending", "Balance being checked"],
    ["cash_debt", "Online repayment required"],
    ["cancelled_unpaid", "Nothing to pay"],
    ["something_new", "Payment update"],
  ])("%s reads %s", (status, label) => {
    expect(paymentStatusLabel(status)).toBe(label);
  });

  it("never calls a paid-in-full order's one payment a downpayment", () => {
    expect(paymentStatusLabel("initial_payment_pending", true)).toBe("Payment being checked");
    expect(paymentStatusLabel("initial_payment_confirmed", true)).toBe("Paid in full");
  });

  it("agrees with the chip when the summary has gone back to unpaid", () => {
    const express = (payment: object) => order({ paymentStatus: "unpaid", payments: { initial: { status: "not_submitted", amountMinor: 1000, rejectedAt: "x" } }, expressOrder: { payment } });
    expect(orderPaymentLabel(express({ release: { receiptRejected: { at: "x" } } }))).toBe("Payment not confirmed");
    expect(orderPaymentLabel(express({ lateReceipt: { at: "x" } }))).toBe("Payment being checked");
    expect(orderPaymentLabel(order({ paymentStatus: "unpaid", payments: { initial: { status: "not_submitted", amountMinor: 1000 } } }))).toBe("Nothing paid yet");
  });

  it("asks no cash for a cancelled order", () => {
    expect(orderPaymentLabel(order({ state: "cancelled", paymentStatus: "cash_due" }))).toBe("Nothing to pay");
    expect(orderPaymentLabel(order({ paymentStatus: "cash_due" }))).toBe("Cash not paid yet");
  });
});

describe("what happens after a payment is sent", () => {
  const waits = "Your supplier starts production once Operations confirms this.";
  const allowed = "Your supplier was allowed to start production before this check.";
  const released = (state: string, over: object = {}) =>
    order({ state, expressOrder: { payment: { release: { method: "qr_ph", kind: "receipt_under_limit", at: "x", ...over } } } });

  const counterCash = { method: "cash_at_pickup", kind: "cash_at_pickup" };

  it.each(["production", "supplier_self_qc", "ready_for_dispatch", "issue_window_open", "completed"])("says the shop was allowed to start, at %s", (state) => {
    expect(afterPayCopy("downpayment", released(state))).toBe(allowed);
  });

  it("says the shop can start, not that it did, when the job is released but not in production", () => {
    expect(afterPayCopy("downpayment", released("payment_authorized"))).toBe("Your supplier can start production before this check is done.");
  });

  it.each(["cancelled", "supplier_assigned", "awaiting_initial_payment", "some_future_state"])("never says it at %s", (state) => {
    expect(afterPayCopy("downpayment", released(state))).toBe(waits);
  });

  it.each(["payment_authorized", "production", "ready_for_dispatch", "cancelled"])("never says it for a counter cash release, at %s", (state) => {
    expect(afterPayCopy("downpayment", released(state, counterCash))).toBe(waits);
  });

  it("keeps today's text when the shop waits for the check", () => {
    expect(afterPayCopy("downpayment")).toBe(waits);
    expect(afterPayCopy("downpayment", order({ state: "initial_payment_review" }))).toBe(waits);
    // An earlier shop's cash choice releases nothing for a receipt under review.
    expect(afterPayCopy("downpayment", released("initial_payment_review", counterCash))).toBe(waits);
    expect(afterPayCopy("downpayment", released("payment_authorized", counterCash))).toBe(waits);
  });

  it("after a rejected receipt, only a shop that had not begun waits", () => {
    const rejected = { receiptRejected: { at: "x", resubmittedAt: "y" } };
    expect(afterPayCopy("downpayment", released("payment_authorized", rejected))).toBe(waits);
    expect(afterPayCopy("downpayment", released("production", rejected))).toBe(allowed);
  });

  it("leaves the balance text alone", () => {
    expect(afterPayCopy("balance", released("production"))).toBe("Final handover is allowed once Operations confirms this.");
  });
});
