import * as api from "@/lib/api";
import { useVouchers } from "@/store/vouchers";
import { voucherCart } from "@/test/checkoutVoucherHarness";
import { voucher, withVoucher } from "@/test/voucherFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listVouchers: jest.fn(),
  addVoucherCode: jest.fn(),
  applyCartVoucher: jest.fn(),
  removeCartVoucher: jest.fn(),
  getCartVoucher: jest.fn(),
}));

const list = jest.mocked(api.listVouchers);
const add = jest.mocked(api.addVoucherCode);
const current = voucher({ expiresAt: "2090-01-01T00:00:00Z" });
const answer = { vouchers: [current], serverTime: new Date().toISOString() };

beforeEach(() => {
  useVouchers.getState().reset();
  list.mockReset().mockResolvedValue(answer);
  add.mockReset();
  jest.mocked(api.applyCartVoucher).mockReset();
  jest.mocked(api.removeCartVoucher).mockReset();
  jest.mocked(api.getCartVoucher).mockReset();
});

it("does not let a read that started before the claim hide the new voucher", async () => {
  let finish!: (data: api.VoucherList) => void;
  list.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const old = useVouchers.getState().load();
  add.mockResolvedValueOnce({ voucher: current, issued: true });
  await useVouchers.getState().addCode("PRINT");
  finish({ ...answer, vouchers: [] });
  await old;
  expect(useVouchers.getState().list).toEqual(answer);
  expect(useVouchers.getState().loading).toBe(false);
});

it("spends a single attempt for simultaneous submit and tap, then obeys the server lock", async () => {
  const retryAt = new Date(Date.now() + 10 * 60_000).toISOString();
  add.mockRejectedValueOnce(new api.ApiError(429, { error: "voucher_code_locked", retryAt }));
  const { addCode } = useVouchers.getState();
  await Promise.all([addCode("TEST"), addCode("TEST")]);
  expect(useVouchers.getState().lockedUntil).toEqual(retryAt);
  expect(await addCode("NEXT")).toMatchObject({ ok: false, lockedUntil: retryAt });
  expect(add).toHaveBeenCalledTimes(1);
  expect(useVouchers.getState().codeNotice).toBeNull();
});

it("drops a previous account's code result before it can be applied or announced", async () => {
  add.mockResolvedValueOnce({ voucher: current, issued: true });
  const pending = useVouchers.getState().addCode("TEST", "old-cart");
  useVouchers.getState().reset();
  expect(await pending).toMatchObject({ ok: false });
  expect(useVouchers.getState().codeNotice).toBeNull();
  expect(list).not.toHaveBeenCalled();
});

it("keeps stale wallet entries available for a retry and clears the error on recovery", async () => {
  const { load } = useVouchers.getState();
  await load();
  list.mockRejectedValueOnce(new Error("offline"));
  await load();
  expect(useVouchers.getState().list).toEqual(answer);
  expect(useVouchers.getState().error).toBeTruthy();
  await load();
  expect(useVouchers.getState().error).toBeNull();
});

describe("changing a voucher while checking out", () => {
  const cart = voucherCart();
  const repriced = withVoucher(cart, current);
  const result = { cart: repriced, serverTime: answer.serverTime };
  const change = () => ({ cartId: cart.id, current: () => true, adopt: jest.fn() });

  it("holds payment from the code claim through repricing, and only adopts the confirmed price", async () => {
    const input = change();
    add.mockResolvedValueOnce({ voucher: current, issued: true });
    jest.mocked(api.applyCartVoucher).mockResolvedValueOnce(result);
    const pending = useVouchers.getState().changeCartVoucher({ ...input, choice: { code: "  test " } });
    expect(useVouchers.getState().changingCartId).toBe(cart.id);
    expect(await useVouchers.getState().changeCartVoucher({ ...input, choice: null })).toBe(false);
    expect(api.removeCartVoucher).not.toHaveBeenCalled();
    expect(await pending).toBe(true);
    expect(add).toHaveBeenCalledWith("TEST");
    expect(api.applyCartVoucher).toHaveBeenCalledWith(cart.id, { voucherId: current.id });
    expect(input.adopt).toHaveBeenCalledWith(repriced, current.id);
    expect(useVouchers.getState().changingCartId).toBeNull();
    expect(useVouchers.getState().codeNotice).toMatchObject({ cartId: cart.id, ok: true });
  });

  it("keeps refusals beside the affected order and does not blame an absent organization", async () => {
    const input = change();
    jest.mocked(api.applyCartVoucher).mockRejectedValueOnce(new api.ApiError(409, { error: "voucher_not_better_than_organization" }));
    expect(await useVouchers.getState().changeCartVoucher({ ...input, choice: { voucherId: current.id } })).toBe(false);
    expect(input.adopt).not.toHaveBeenCalled();
    const notice = useVouchers.getState().codeNotice;
    expect(notice).toMatchObject({ ok: false, cartId: cart.id });
    expect(notice?.text).not.toMatch(/organization/i);
    expect(useVouchers.getState().changingCartId).toBeNull();
  });

  it("ignores a superseded claim before applying it to any basket", async () => {
    let live = true;
    const input = change();
    add.mockResolvedValueOnce({ voucher: current, issued: true });
    const pending = useVouchers.getState().changeCartVoucher({ ...input, current: () => live, choice: { code: "TEST" } });
    live = false;
    expect(await pending).toBe(false);
    expect(api.applyCartVoucher).not.toHaveBeenCalled();
    expect(input.adopt).not.toHaveBeenCalled();
  });

  it("does not publish old-account prices or clear the next account's pending change", async () => {
    const input = change();
    jest.mocked(api.removeCartVoucher).mockResolvedValueOnce({ ...result, cart });
    const pending = useVouchers.getState().changeCartVoucher({ ...input, choice: null });
    useVouchers.getState().reset();
    useVouchers.setState({ changingCartId: "new-cart" });
    expect(await pending).toBe(false);
    expect(input.adopt).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    expect(useVouchers.getState().changingCartId).toBe("new-cart");
  });

  it("checks a lost removal reply without retrying the write", async () => {
    const input = change();
    jest.mocked(api.removeCartVoucher).mockRejectedValueOnce(new Error("lost response"));
    jest.mocked(api.getCartVoucher).mockResolvedValueOnce({ ...result, cart });
    expect(await useVouchers.getState().changeCartVoucher({ ...input, choice: null })).toBe(true);
    expect(api.getCartVoucher).toHaveBeenCalledWith(cart.id);
    expect(api.removeCartVoucher).toHaveBeenCalledTimes(1);
    expect(input.adopt).toHaveBeenCalledWith(cart, null);
    expect(useVouchers.getState().removedCarts).toContain(cart.id);
  });

  it("rejects another cart's quote", async () => {
    const input = change();
    jest.mocked(api.applyCartVoucher).mockResolvedValueOnce({ ...result, cart: { ...repriced, id: "other" } });
    expect(await useVouchers.getState().changeCartVoucher({ ...input, choice: { voucherId: current.id } })).toBe(false);
    expect(input.adopt).not.toHaveBeenCalled();
    expect(useVouchers.getState().codeNotice).toMatchObject({ ok: false, cartId: cart.id });
  });
});
