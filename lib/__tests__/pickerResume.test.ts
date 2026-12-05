import type { Order } from "@/lib/api";
import {
  filesRestoreProblem,
  parsePickerResume,
  payLeftLabel,
  PICKER_RESUME_MAX_MS,
  receiptResumeLine,
  receiptStillDue,
  resumeFor,
  type PickerResumeRecord,
} from "@/lib/pickerResume";
import { acceptedOrder, FIXED_NOW, QR_OPTION } from "@/test/acceptFirstFixtures";

const receipt: PickerResumeRecord = { kind: "express_receipt", orderId: "ord_1", attemptId: "a1", userId: "u1", at: 1_000 };
const CASH = { method: "cash_at_pickup" as const, available: true, reason: null };

describe("picker resume rules", () => {
  it("offers the record to the account that opened the picker, while it is recent", () => {
    expect(resumeFor(receipt, "u1", 1_000 + 60_000)).toEqual(receipt);
  });

  it("never offers it to another account, a signed-out phone, or once it is old", () => {
    expect(resumeFor(receipt, "u2", 2_000)).toBeNull();
    expect(resumeFor(receipt, null, 2_000)).toBeNull();
    expect(resumeFor(receipt, "u1", 1_000 + PICKER_RESUME_MAX_MS + 1)).toBeNull();
    expect(resumeFor(receipt, "u1", 500)).toBeNull();
  });

  it("reads what it wrote and nothing malformed", () => {
    expect(parsePickerResume(JSON.stringify(receipt))).toEqual(receipt);
    const files = { kind: "express_files", fileIds: ["f1", 7, "f2"], planPreset: "whiteprint", attemptId: "a2", userId: "u1", at: 5 };
    expect(parsePickerResume(JSON.stringify(files))).toEqual({ ...files, fileIds: ["f1", "f2"] });
    expect(parsePickerResume("{")).toBeNull();
    expect(parsePickerResume(JSON.stringify({ ...receipt, attemptId: undefined }))).toBeNull();
    expect(parsePickerResume(JSON.stringify({ ...receipt, orderId: "" }))).toBeNull();
    expect(parsePickerResume(JSON.stringify({ kind: "other", attemptId: "a", userId: "u1", at: 1 }))).toBeNull();
    expect(parsePickerResume(null)).toBeNull();
  });
});

describe("whether the receipt is still due, from the order GRIDGO sends now", () => {
  it("is due while the shop's acceptance waits on payment and QR is offered, until GRIDGO's payBy", () => {
    const order = acceptedOrder([CASH, QR_OPTION]);
    const due = receiptStillDue(order, FIXED_NOW, true);
    expect(due?.payBy).toBe(order.expressOrder?.payBy);
    expect(payLeftLabel(due?.payBy ?? null, FIXED_NOW, true)).toBe("4:52");
    expect(receiptResumeLine("4:52")).toBe("Pay within 4:52. The screenshot you chose did not come through. Add it again.");
  });

  it("is not due once the pay window has passed, QR is gone, the request moved, or it was paid or cancelled", () => {
    const order = acceptedOrder([CASH, QR_OPTION]);
    expect(receiptStillDue(order, FIXED_NOW + 293_000, true)).toBeNull();
    expect(receiptStillDue(acceptedOrder([CASH, { ...QR_OPTION, available: false }]), FIXED_NOW, true)).toBeNull();
    const moved = acceptedOrder([QR_OPTION], { status: "moved", request: { requestId: "r1", nextOrderId: "ord_2" } } as never);
    expect(receiptStillDue(moved, FIXED_NOW, true)).toBeNull();
    expect(receiptStillDue(acceptedOrder([QR_OPTION], { payment: { ...order.expressOrder!.payment!, status: "submitted" } } as never, { state: "initial_payment_review" }), FIXED_NOW, true)).toBeNull();
    expect(receiptStillDue({ ...order, state: "cancelled" } as Order, FIXED_NOW, true)).toBeNull();
  });

  it("draws no time without GRIDGO's clock", () => {
    expect(payLeftLabel(new Date(FIXED_NOW + 60_000).toISOString(), FIXED_NOW, false)).toBeNull();
    expect(receiptResumeLine(null)).toBe("The screenshot you chose did not come through. Add it again.");
  });

  it("names files that did not come back", () => {
    expect(filesRestoreProblem(0)).toBeNull();
    expect(filesRestoreProblem(1)).toBe("One of your files could not be brought back. Add it again.");
    expect(filesRestoreProblem(2)).toBe("2 of your files could not be brought back. Add them again.");
  });
});
