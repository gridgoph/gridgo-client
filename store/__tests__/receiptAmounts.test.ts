import { createPaymentDraft } from "@/store/checkoutPayment";

it("keeps the amount the QR asked for, though the total moved while paying and uploading", () => {
  const store = createPaymentDraft();
  store.getState().noteDue(47398, true);
  store.getState().noteDue(51748, true);
  store.getState().noteDue(51748, false);
  store.getState().beginProof();
  store.getState().noteDue(60000, false);
  store.getState().noteReceiptAmount("old", 60000);
  store.getState().noteReceiptAmount("old", 99999);
  expect(store.getState().receiptAmounts.old).toBe(47398);
  // The QR opened again for the new amount: the next screenshot is for that.
  store.getState().noteDue(60000, true);
  store.getState().beginProof();
  store.getState().noteReceiptAmount("new", 60000);
  expect(store.getState().receiptAmounts).toEqual({ old: 47398, new: 60000 });
});

it("uses what was due at the pick when the QR was never opened here", () => {
  const store = createPaymentDraft();
  store.getState().noteDue(5000, false);
  store.getState().beginProof();
  store.getState().noteDue(6000, false);
  store.getState().noteReceiptAmount("f", 6000);
  expect(store.getState().receiptAmounts.f).toBe(5000);
});
