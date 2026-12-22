import * as api from "@/lib/api";
import { useVouchers } from "@/store/vouchers";
import { voucher } from "@/test/voucherFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listVouchers: jest.fn(),
  addVoucherCode: jest.fn(),
}));

const list = jest.mocked(api.listVouchers);
const add = jest.mocked(api.addVoucherCode);
const current = voucher({ expiresAt: "2090-01-01T00:00:00Z" });
const answer = { vouchers: [current], serverTime: new Date().toISOString() };

beforeEach(() => {
  useVouchers.getState().reset();
  list.mockReset().mockResolvedValue(answer);
  add.mockReset();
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
