import { ApiError, payExpress } from "@/lib/api";
import { receiptOutcome } from "@/lib/expressResend";

// Closing review of gridgo-client#557, 1a: a 2xx counts as a payment result only when it is
// Express Pay's answer for this same order. Anything else is an unknown result.

const answer = (body: string, status = 200) =>
  jest.spyOn(global, "fetch").mockResolvedValue(new Response(body, { status, headers: { "content-type": "application/json" } }));
const body = { method: "qr_ph" as const, reference: "1234567890", proofFileId: "file_receipt" };

afterEach(() => jest.restoreAllMocks());

it("returns Express Pay's result for this order", async () => {
  answer(JSON.stringify({ orderId: "order_1", state: "initial_payment_review", expressOrder: { acceptFlow: 2 } }));
  await expect(payExpress("order_1", body)).resolves.toMatchObject({ orderId: "order_1", state: "initial_payment_review" });
});

it.each([
  ["an HTML page", "<html><body>OK</body></html>"],
  ["an empty body", ""],
  ["a plain string", JSON.stringify("ok")],
  ["an object with no order", JSON.stringify({ ok: true })],
  ["another order's result", JSON.stringify({ orderId: "order_2", state: "production", expressOrder: { acceptFlow: 2 } })],
  ["a result with no Express order", JSON.stringify({ orderId: "order_1", state: "production" })],
])("treats %s with a 200 as an unknown result, never a success", async (_name, text) => {
  answer(text);
  const failure = await payExpress("order_1", body).then(
    () => null,
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(Error);
  expect(failure).not.toBeInstanceOf(ApiError);
  expect(receiptOutcome(failure)).toEqual({ kind: "uncertain" });
});
