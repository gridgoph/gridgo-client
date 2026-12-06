import * as api from "@/lib/api";
import { useExpressPayStart } from "@/store/expressPayStart";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), startExpressPayment: jest.fn() }));

// gridgo-api#570: one pay/start per order, and its answer is the amount to pay.
// The order shows ₱43.50 to pay.
const order = acceptedOrder([QR_OPTION]);
const started = (amountMinor: number, orderId = order.id) =>
  ({ orderId, state: order.state, expressOrder: order.expressOrder!, paymentStart: { at: "t", amountMinor, expiresAt: "p" } }) as never;
const entry = () => useExpressPayStart.getState().entries[order.id];

beforeEach(() => {
  useExpressPayStart.getState().reset();
  jest.mocked(api.startExpressPayment).mockReset();
});

it("asks once, however often it is started, and holds GRIDGO's amount", async () => {
  jest.mocked(api.startExpressPayment).mockResolvedValue(started(4350));
  const first = useExpressPayStart.getState().start(order);
  const second = useExpressPayStart.getState().start(order);
  expect(await second).toBeNull();
  expect(await first).toMatchObject({ paymentStart: { amountMinor: 4350 } });
  // Re-entering Pay does not ask again.
  expect(await useExpressPayStart.getState().start(order)).toBeNull();
  expect(api.startExpressPayment).toHaveBeenCalledTimes(1);
  expect(entry()).toMatchObject({ phase: "held", payMinor: 4350, accepted: true });
});

it("a different amount than the client saw waits until they accept it", async () => {
  jest.mocked(api.startExpressPayment).mockResolvedValue(started(2900));
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "held", payMinor: 2900, baselineMinor: 4350, accepted: false });
  useExpressPayStart.getState().accept(order.id);
  expect(entry()).toMatchObject({ payMinor: 2900, accepted: true });
});

// Review of #558, finding 2: the amount is the one on screen when the client tapped into QR.
it("compares with the amount the client tapped, not a later read", async () => {
  jest.mocked(api.startExpressPayment).mockResolvedValue(started(4350));
  useExpressPayStart.getState().prepare(order.id, 6050);
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ baselineMinor: 6050, payMinor: 4350, accepted: false });
});

it("an order GRIDGO already holds is not asked again", async () => {
  const held = acceptedOrder([QR_OPTION]);
  held.expressOrder!.payment!.start = { at: "t", amountMinor: 4350, expiresAt: "p" };
  expect(await useExpressPayStart.getState().start(held)).toBeNull();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
  expect(useExpressPayStart.getState().entries[held.id]).toMatchObject({ phase: "held", payMinor: 4350, accepted: true });
});

// Review of #558, finding 1 and its follow-up.
it("only the older GRIDGO's own 404 pays as before, and only for this visit", async () => {
  jest.mocked(api.startExpressPayment).mockRejectedValueOnce(new api.ApiError(404, { error: "not_found" }));
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "legacy", payMinor: 4350, accepted: true });
  useExpressPayStart.getState().leave(order.id);
  expect(entry()).toBeUndefined();

  jest.mocked(api.startExpressPayment).mockRejectedValueOnce(new api.ApiError(404, "<html>Not Found</html>"));
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "failed", payMinor: null });
});

it("an answer for another order, or a negative amount, is not an amount to pay", async () => {
  jest.mocked(api.startExpressPayment).mockResolvedValueOnce(started(2900, "order_other"));
  expect(await useExpressPayStart.getState().start(order)).toBeNull();
  expect(entry()).toMatchObject({ phase: "failed", payMinor: null });
  useExpressPayStart.getState().clear(order.id);
  jest.mocked(api.startExpressPayment).mockResolvedValueOnce(started(-100));
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "failed", payMinor: null });
});

it("compares with the amount a QR was shown with, which outlasts the visit", async () => {
  jest.mocked(api.startExpressPayment).mockResolvedValueOnce(started(2900));
  await useExpressPayStart.getState().start(order, 4350);
  expect(entry()).toMatchObject({ phase: "held", payMinor: 2900, baselineMinor: 4350, accepted: false });
});

it("a refusal can be asked again after it is cleared", async () => {
  jest.mocked(api.startExpressPayment).mockRejectedValueOnce(new api.ApiError(409, { error: "express_payment_not_due" }));
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "refused" });
  jest.mocked(api.startExpressPayment).mockResolvedValueOnce(started(4350));
  useExpressPayStart.getState().clear(order.id);
  await useExpressPayStart.getState().start(order);
  expect(api.startExpressPayment).toHaveBeenCalledTimes(2);
  expect(entry()).toMatchObject({ phase: "held" });
});

it("an older-GRIDGO answer asked again after a read showed a price history is a failure, not a loop", async () => {
  jest.mocked(api.startExpressPayment).mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "legacy" });
  await useExpressPayStart.getState().start(order);
  expect(entry()).toMatchObject({ phase: "failed", payMinor: null });
});

// Confirmation review of #558, item 1: a read that already proves the newer contract never takes the older path.
it("a JSON 404 for an order that already shows a price history or a hold is a failure on the first try", async () => {
  jest.mocked(api.startExpressPayment).mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
  const lowered = acceptedOrder([QR_OPTION], { priceChanges: [{ id: "c", at: "t", direction: "lowered", newPrintingMinor: 1, newTotalMinor: 2900 }] as never });
  await useExpressPayStart.getState().start(lowered);
  expect(useExpressPayStart.getState().entries[lowered.id]).toMatchObject({ phase: "failed", payMinor: null });
});
