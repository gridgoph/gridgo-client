import {
  VOUCHER_CASH_BLOCKED_TITLE,
  VOUCHER_CASH_CLOSE_LINE,
  VOUCHER_CASH_PAST_PAYMENT,
  VOUCHER_CASH_WAIT_LINE,
  voucherCashBlockedHistory,
} from "@/lib/voucherCashBlocked";
import { blockedField } from "@/test/voucherCashBlockedFixtures";

const blocked = (nextStep?: "wait_for_gridgo" | "client_closes_order") =>
  ({ state: "ready_for_dispatch", expressOrder: { voucherCashBlocked: blockedField(nextStep) } }) as never;

it("leads with the hold and GRIDGO's next step", () => {
  expect(voucherCashBlockedHistory(blocked())?.lead).toEqual({ title: VOUCHER_CASH_BLOCKED_TITLE, body: VOUCHER_CASH_WAIT_LINE });
  expect(voucherCashBlockedHistory(blocked("client_closes_order"))?.lead.body).toBe(VOUCHER_CASH_CLOSE_LINE);
});

it("marks only the steps that asked for payment as past", () => {
  const { pastNote } = voucherCashBlockedHistory(blocked())!;
  for (const state of ["awaiting_checkout", "awaiting_initial_payment", "awaiting_downpayment"]) {
    expect(pastNote({ state })).toBe(VOUCHER_CASH_PAST_PAYMENT);
  }
  for (const state of ["submitted", "payment_authorized", "production", "ready_for_dispatch"]) {
    expect(pastNote({ state })).toBeNull();
  }
});

it("changes nothing for an order that is not blocked, or no longer is", () => {
  expect(voucherCashBlockedHistory({ state: "ready_for_dispatch", expressOrder: {} } as never)).toBeNull();
  expect(voucherCashBlockedHistory({ state: "cancelled", expressOrder: { voucherCashBlocked: blockedField() } } as never)).toBeNull();
});
