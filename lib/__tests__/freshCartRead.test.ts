import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { useVouchers } from "@/store/vouchers";

/** The last price read before an order never takes another caller's pending answer (money review, 23 Dec 2026). */

const quote = (totalMinor: number, voucherDiscountMinor = 0) =>
  ({ clientItemSubtotalMinor: totalMinor, totalMinor, downpaymentMinor: totalMinor, voucherDiscountMinor }) as unknown as api.CartQuote;
const reply = (totalMinor: number, voucherDiscountMinor = 0) =>
  ({ ok: true, status: 200, text: async () => JSON.stringify({ cart: { id: "cart_1", state: "draft", clientQuote: quote(totalMinor, voucherDiscountMinor) }, serverTime: null }) }) as Response;

beforeEach(() => {
  setLiveOwner("client-a");
  api.setToken("tok_a");
  api.setTokenProvider(null);
  useVouchers.getState().reset();
});
afterEach(() => {
  jest.restoreAllMocks();
  api.setToken(null);
});

/** The first answer was priced before the change and arrives late; the next one has the new price. */
function lateFirst(discount = 0) {
  let release!: () => void;
  const fetchMock = jest.spyOn(global, "fetch")
    .mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(reply(10_000, discount)); }))
    .mockResolvedValue(reply(12_000, discount));
  return { fetchMock, release: () => release() };
}

it("reads the basket again although a refresh is still waiting, and leaves that one alone", async () => {
  const { fetchMock, release } = lateFirst();
  const refresh = api.getCart("cart_1");
  const last = api.getCart("cart_1", { fresh: true });
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  expect((await last).clientQuote?.totalMinor).toBe(12_000);
  expect((await refresh).clientQuote?.totalMinor).toBe(10_000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each([["no voucher", 0], ["a voucher", 500]])("Express and group see the new price with %s", async (_name, discount) => {
  const { release } = lateFirst(discount);
  const refresh = discount ? api.getCartVoucher("cart_1") : api.getCart("cart_1");
  const checked = useVouchers.getState().verifyExpressPrice("cart_1", quote(10_000, discount) as unknown as api.ExpressQuote);
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  await refresh;
  expect(await checked).toMatchObject({ totalMinor: 12_000 });
});
