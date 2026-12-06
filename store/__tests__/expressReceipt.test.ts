import { draftOf, EMPTY_PROOF } from "@/store/checkoutPayment";
import { blocked, clearExpressReceipts, needsCheckAgain, receiptAttemptKey, receiptDraftKey, useAcceptFirstPayment, useReceiptSends } from "@/store/expressReceipt";

// Review of gridgo-client#557, findings 2 and 7.

const stored = (fileId: string) => ({ phase: "stored" as const, fileId, fileName: `${fileId}.png`, localUri: null, progress: 1, error: null });
const A = receiptDraftKey("client_1", "order_a");
const B = receiptDraftKey("client_1", "order_b");

beforeEach(() => clearExpressReceipts());

describe("the receipt draft, per account and order (finding 7)", () => {
  it("binding another order sets the chosen receipt aside, and coming back restores it", () => {
    const draft = useAcceptFirstPayment.getState();
    draft.bind(A);
    useAcceptFirstPayment.getState().setProof(stored("receipt_a"));
    useAcceptFirstPayment.getState().setReference("1111111111");
    useAcceptFirstPayment.getState().bind(B);
    expect(useAcceptFirstPayment.getState().proof).toEqual(EMPTY_PROOF);
    useAcceptFirstPayment.getState().bind(A);
    expect(useAcceptFirstPayment.getState().proof.fileId).toBe("receipt_a");
    expect(useAcceptFirstPayment.getState().reference).toBe("1111111111");
  });

  it("a form reads its own draft whichever is bound (confirmation round, finding 7)", () => {
    useAcceptFirstPayment.getState().bind(A);
    useAcceptFirstPayment.getState().setProof(stored("receipt_a"));
    useAcceptFirstPayment.getState().bind(B);
    expect(draftOf(useAcceptFirstPayment.getState(), A, "proof").fileId).toBe("receipt_a");
    expect(draftOf(useAcceptFirstPayment.getState(), B, "proof")).toEqual(EMPTY_PROOF);
  });

  it("a success clears only its own draft", () => {
    useAcceptFirstPayment.getState().bind(A);
    useAcceptFirstPayment.getState().setProof(stored("receipt_a"));
    useAcceptFirstPayment.getState().bind(B);
    useAcceptFirstPayment.getState().setProof(stored("receipt_b"));
    // A's late success while B is on screen.
    useAcceptFirstPayment.getState().forget(A);
    expect(useAcceptFirstPayment.getState().proof.fileId).toBe("receipt_b");
    useAcceptFirstPayment.getState().bind(A);
    expect(useAcceptFirstPayment.getState().proof).toEqual(EMPTY_PROOF);
  });

  it("an account change clears every draft", () => {
    useAcceptFirstPayment.getState().bind(A);
    useAcceptFirstPayment.getState().setProof(stored("receipt_a"));
    useAcceptFirstPayment.getState().bind(B);
    clearExpressReceipts();
    useAcceptFirstPayment.getState().bind(A);
    expect(useAcceptFirstPayment.getState().proof).toEqual(EMPTY_PROOF);
  });
});

describe("one send per account, order and rejection (finding 2)", () => {
  const key = receiptAttemptKey("client_1", "order_a", "2026-12-06T00:00:00.000Z");

  it("a second form cannot claim a send in flight", () => {
    expect(useReceiptSends.getState().begin(key, "order_a")).toBe(true);
    expect(useReceiptSends.getState().begin(key, "order_a")).toBe(false);
    useReceiptSends.getState().finish(key);
    expect(useReceiptSends.getState().begin(key, "order_a")).toBe(true);
  });

  it("after an unknown answer only a read STARTED after it, and succeeded, lets a send through", () => {
    const sends = () => useReceiptSends.getState();
    sends().begin(key, "order_a");
    // A read already on its way when the answer went missing (a remount's GET).
    const early = sends().readStarted("order_a");
    sends().uncertain(key);
    sends().readSucceeded("order_a", early);
    expect(sends().begin(key, "order_a")).toBe(false);
    // A read started afterwards that fails: Check again, never Send.
    const failed = sends().readStarted("order_a");
    sends().readFailed("order_a", failed);
    expect(needsCheckAgain(sends().attempts[key], sends().reads.order_a)).toBe(true);
    expect(sends().begin(key, "order_a")).toBe(false);
    // Another order's read does not count.
    const other = sends().readStarted("order_b");
    sends().readSucceeded("order_b", other);
    expect(blocked(sends().attempts[key], sends().reads.order_a)).toBe(true);
    const late = sends().readStarted("order_a");
    sends().readSucceeded("order_a", late);
    expect(needsCheckAgain(sends().attempts[key], sends().reads.order_a)).toBe(false);
    expect(sends().begin(key, "order_a")).toBe(true);
  });

  it("a new rejection is a new attempt", () => {
    expect(receiptAttemptKey("client_1", "order_a", "x")).not.toBe(receiptAttemptKey("client_1", "order_a", "y"));
    expect(receiptAttemptKey("client_1", "order_a", "x")).not.toBe(receiptAttemptKey("client_2", "order_a", "x"));
  });
});
