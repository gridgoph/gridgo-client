import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter, PayStep } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { useNewTotals } from "@/store/newTotals";
import { useVouchers } from "@/store/vouchers";
import { voucherCart } from "@/test/checkoutVoucherHarness";
import { voucher, withVoucher } from "@/test/voucherFixtures";
import { useExpressPayment } from "@/store/checkoutPayment";
import { expressChoices, useExpress } from "@/store/express";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getCart: jest.fn(),
  getCartVoucher: jest.fn(),
  applyCartVoucher: jest.fn(),
  removeCartVoucher: jest.fn(),
  discardExpressDraft: jest.fn(async () => undefined),
  addVoucherCode: jest.fn(),
  listVouchers: jest.fn(),
  checkoutExpress: jest.fn(),
}));
jest.mock("@/store/artworkRights", () => ({
  ...jest.requireActual("@/store/artworkRights"),
  artworkRightsPayload: jest.fn(async () => null),
}));

const item = voucher({ expiresAt: "2099-01-01T00:00:00Z" });
const cart = voucherCart();
const repriced = withVoucher(cart, item);
const serverTime = new Date().toISOString();

async function show(applied = false) {
  useVouchers.getState().reset();
  useNewTotals.getState().reset();
  jest.clearAllMocks();
  jest.mocked(api.listVouchers).mockResolvedValue({ vouchers: [item], serverTime });
  jest.mocked(api.addVoucherCode).mockResolvedValue({ voucher: item, issued: false });
  useExpress.getState().reset();
  useExpress.setState({
    step: "pay",
    files: [WHO_PRINTS_FILE],
    prints: [defaultPrint(WHO_PRINTS_FILE)],
    place: { lat: 7.07, lng: 125.61, label: "My location", addressId: "a_1" },
    fulfilment: "delivery",
    whoPrints: "off",
    shops: [printerCard()],
    supplierId: "shop_1",
  });
  const key = choicesKey(expressChoices(useExpress.getState()));
  const draft = {
    cartId: "cart_1",
    confirmation: "conf_1",
    shop: printerCard(),
    paymentTiming: "after_acceptance",
    quote: (applied ? repriced : cart).clientQuote,
  } as unknown as api.ExpressDraft;
  useExpress.setState({ draft: { status: "ready", key, draft } });
  useExpress.getState().setTicked(true);
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);

  await renderScreen(<><PayStep /><PayFooter /></>);
  await fireEvent.press(screen.getByLabelText(/^Total: /));
}

it("locks Pay until the new total lands and remembers only an accepted voucher", async () => {
  let answer!: (result: api.CartVoucherResult) => void;
  jest.mocked(api.applyCartVoucher).mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  await show();
  await fireEvent.changeText(screen.getByLabelText("Voucher code"), "test");
  await fireEvent.press(screen.getByLabelText("Add code"));
  await waitFor(() => expect(api.applyCartVoucher).toHaveBeenCalledWith("cart_1", { voucherId: item.id }));
  expect(useExpress.getState().voucherId).toBeNull();
  expect(screen.getByRole("button", { name: "Place order · ₱69.00" })).toBeDisabled();
  await act(async () => answer({ cart: repriced, serverTime }));
  expect(useExpress.getState().voucherId).toBe(item.id);
  expect(screen.getByRole("button", { name: "Place order · ₱54.00" })).toBeEnabled();
  expect(screen.getByText("−₱15.00")).toBeTruthy();
});

it("keeps the accepted price and the current choice if removal is refused", async () => {
  await show(true);
  useExpress.getState().chooseVoucher(item.id);
  jest.mocked(api.removeCartVoucher).mockRejectedValueOnce(new api.ApiError(409, { error: "voucher_unavailable" }));
  await fireEvent.press(screen.getByLabelText("Remove voucher"));
  expect(useVouchers.getState().codeNotice).toMatchObject({ cartId: "cart_1", ok: false });
  expect(screen.getByText(useVouchers.getState().codeNotice!.text)).toBeTruthy();
  expect(useExpress.getState().voucherId).toBe(item.id);
  expect(screen.getByText("−₱15.00")).toBeTruthy();
});

it("stops before submission when a reserved saving expires and shows the changed amount", async () => {
  await show(true);
  jest.mocked(api.getCartVoucher).mockResolvedValueOnce({ cart, serverTime });
  await fireEvent.press(screen.getByText("Place order · ₱54.00"));
  expect(await screen.findByText("Place order · ₱69.00")).toBeTruthy();
  expect(screen.getByText(/total changed/i)).toBeTruthy();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
  expect(useExpress.getState().checkouts).toEqual({});
});

it("keeps the draft available to retry when GRIDGO can't confirm a saving", async () => {
  await show(true);
  jest.mocked(api.getCartVoucher).mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(screen.getByText("Place order · ₱54.00"));
  expect(await screen.findByText(/confirm the total/)).toBeTruthy();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
  expect(useExpress.getState().checkouts).toEqual({});
  expect(screen.getByRole("button", { name: "Place order · ₱54.00" })).toBeEnabled();
});

it("sends an unchanged draft once after verifying the price", async () => {
  await show(true);
  jest.mocked(api.getCartVoucher).mockResolvedValueOnce({ cart: repriced, serverTime });
  jest.mocked(api.checkoutExpress).mockRejectedValueOnce(new api.ApiError(409, { error: "payment_invalid" }));
  await fireEvent.press(screen.getByText("Place order · ₱54.00"));
  await waitFor(() => expect(api.checkoutExpress).toHaveBeenCalledTimes(1));
  expect(api.getCartVoucher).toHaveBeenCalledWith("cart_1", { fresh: true });
  expect(api.checkoutExpress).toHaveBeenCalledWith("cart_1", expect.objectContaining({ payment: null, confirmation: "conf_1" }));
});

it("sends nothing when the rights or the receipt changed while the price was read", async () => {
  await show(true);
  let answer: (value: Awaited<ReturnType<typeof api.getCartVoucher>>) => void = () => undefined;
  jest.mocked(api.getCartVoucher).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  await fireEvent.press(screen.getByText("Place order · ₱54.00"));
  await waitFor(() => expect(api.getCartVoucher).toHaveBeenCalled());
  await act(async () => useExpressPayment.setState({ reference: "9999999999999" }));
  await act(async () => answer({ cart: repriced, serverTime }));
  expect(await screen.findByText(/changed while it was being sent/)).toBeTruthy();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
});

it("GRIDGO refusing the approved amounts asks for the new total to be agreed to", async () => {
  await show(true);
  jest.mocked(api.getCartVoucher).mockResolvedValueOnce({ cart: repriced, serverTime });
  jest.mocked(api.checkoutExpress).mockRejectedValueOnce(new api.ApiError(409, { error: "checkout_total_changed" }));
  jest.mocked(api.getCart).mockResolvedValue(cart);
  await fireEvent.press(screen.getByText("Place order · ₱54.00"));
  expect(await screen.findByText(/Your total changed from ₱54\.00 to ₱69\.00/)).toBeTruthy();
  // Paid after the shop accepts: only the total is approved here.
  expect(jest.mocked(api.checkoutExpress).mock.calls[0][1].approved).toEqual({ expectedTotalMinor: 5400 });
  await fireEvent.press(screen.getByText("Place order · ₱69.00"));
  expect(api.checkoutExpress).toHaveBeenCalledTimes(1);
});
