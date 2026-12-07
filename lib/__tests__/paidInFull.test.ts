import { paidInFull, paymentConfirmed } from "@/lib/orderTracker";

// Review of #568 (C7): "Already paid" only when the confirmed money covers
// the order. A confirmed downpayment with a balance still to come is paid,
// but not in full.
const installment = (status: string) => ({ status, amountMinor: 100, method: "qr_manual" });

it("is paid in full when the up-front payment was the whole order", () => {
  expect(paidInFull({ payments: { initial: installment("confirmed"), final_online: installment("not_required") } } as never)).toBe(true);
  expect(paidInFull({ downpaymentPercent: 100, payments: { initial: installment("confirmed") } } as never)).toBe(true);
  expect(paidInFull({ expressOrder: { payment: { status: "confirmed" } } } as never)).toBe(true);
});

it("is not paid in full while a confirmed downpayment leaves a balance", () => {
  const legacy = { downpaymentPercent: 75, balanceMinor: 2500, payments: { downpayment: installment("confirmed"), balance: installment("pending") } };
  expect(paymentConfirmed(legacy as never)).toBe(true);
  expect(paidInFull(legacy as never)).toBe(false);
  expect(paidInFull({ ...legacy, payments: { ...legacy.payments, balance: installment("confirmed") } } as never)).toBe(true);
});

it("is not paid while the receipt is checked, rejected, or cash is still owed", () => {
  for (const status of ["pending_confirmation", "rejected", "pending"]) {
    expect(paidInFull({ payments: { initial: installment(status) }, expressOrder: { payment: { status } } } as never)).toBe(false);
  }
});
