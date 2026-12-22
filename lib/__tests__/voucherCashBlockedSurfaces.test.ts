import { paymentSummary } from "@/lib/orderSections";
import { receiptFromOrder, receiptPaymentLine } from "@/lib/receipt";
import { VOUCHER_CASH_CLOSE_LINE, VOUCHER_CASH_WAIT_LINE } from "@/lib/voucherCashBlocked";
import { qaBlockedOrder } from "@/test/voucherCashBlockedFixtures";

describe("an order that cannot be paid in cash (dev-vouchercash-20261218)", () => {
  it("folds Payment details as blocked, never as a cash or unpaid line", () => {
    expect(paymentSummary(qaBlockedOrder())).toBe("Cannot be paid in cash · ₱23.50");
  });

  it("gives the receipt slip GRIDGO's next step, not a payment status", () => {
    const view = receiptFromOrder(qaBlockedOrder())!;
    expect(view.cashBlockedLine).toBe(VOUCHER_CASH_WAIT_LINE);
    expect(receiptPaymentLine(view)).toBe(`Cannot be paid in cash. ${VOUCHER_CASH_WAIT_LINE}`);
  });

  it("says close the order once GRIDGO opened the recovery", () => {
    expect(receiptFromOrder(qaBlockedOrder({ nextStep: "client_closes_order" }))!.cashBlockedLine).toBe(VOUCHER_CASH_CLOSE_LINE);
  });
});
