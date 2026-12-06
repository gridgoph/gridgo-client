import * as api from "@/lib/api";
import { useExpressPayStart } from "@/store/expressPayStart";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), startExpressPayment: jest.fn() }));

// gridgo-api#570: one pay/start per order, and its answer is the amount to pay.
const order = acceptedOrder([QR_OPTION]);
const started = (amountMinor: number) =>
  ({ orderId: order.id, state: order.state, expressOrder: order.expressOrder!, paymentStart: { at: "t", amountMinor, expiresAt: "p" } }) as never;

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
  expect(useExpressPayStart.getState().holds[order.id]).toEqual({ phase: "held", amountMinor: 4350, seen: true });
});

it("a different amount than the screen showed waits until the client has seen it", async () => {
  jest.mocked(api.startExpressPayment).mockResolvedValue(started(2900));
  await useExpressPayStart.getState().start(order);
  expect(useExpressPayStart.getState().holds[order.id]).toEqual({ phase: "held", amountMinor: 2900, seen: false });
  useExpressPayStart.getState().see(order.id);
  expect(useExpressPayStart.getState().holds[order.id]).toMatchObject({ seen: true });
});

it("an order GRIDGO already holds is not asked again", async () => {
  const held = acceptedOrder([QR_OPTION], {}, {});
  held.expressOrder!.payment!.start = { at: "t", amountMinor: 4350, expiresAt: "p" };
  expect(await useExpressPayStart.getState().start(held)).toBeNull();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
  expect(useExpressPayStart.getState().holds[held.id]).toEqual({ phase: "held", amountMinor: 4350, seen: true });
});

it("an older GRIDGO pays as before; a refusal can be asked again after it is cleared", async () => {
  jest.mocked(api.startExpressPayment).mockRejectedValueOnce(new api.ApiError(404, { error: "not_found" }));
  await useExpressPayStart.getState().start(order);
  expect(useExpressPayStart.getState().holds[order.id]).toEqual({ phase: "legacy" });

  useExpressPayStart.getState().reset();
  jest.mocked(api.startExpressPayment).mockRejectedValueOnce(new api.ApiError(409, { error: "express_payment_not_due" }));
  await useExpressPayStart.getState().start(order);
  expect(useExpressPayStart.getState().holds[order.id]).toMatchObject({ phase: "refused" });
  jest.mocked(api.startExpressPayment).mockResolvedValueOnce(started(4350));
  useExpressPayStart.getState().clear(order.id);
  await useExpressPayStart.getState().start(order);
  // The older-GRIDGO read, the refusal, and the retry after it was cleared.
  expect(api.startExpressPayment).toHaveBeenCalledTimes(3);
  expect(useExpressPayStart.getState().holds[order.id]).toMatchObject({ phase: "held" });
});
