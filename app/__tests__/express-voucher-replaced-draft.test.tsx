import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter, PayStep } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { useNewTotals } from "@/store/newTotals";
import { useVouchers } from "@/store/vouchers";
import { ADDED, expressVoucherServer, forgetVoucherHolds, openPricedExpress, setCopies } from "@/test/expressVoucherServer";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({})),
  createExpressDraft: jest.fn(),
  discardExpressDraft: jest.fn(),
  applyCartVoucher: jest.fn(),
  removeCartVoucher: jest.fn(),
  getCartVoucher: jest.fn(),
  addVoucherCode: jest.fn(),
  listVouchers: jest.fn(),
  checkoutExpress: jest.fn(),
}));

let server: ReturnType<typeof expressVoucherServer>;

afterEach(() => act(async () => forgetVoucherHolds(server)));

async function changeCopies(copies: number) {
  await act(async () => {
    setCopies(copies);
    useExpress.getState().setTicked(true);
    await useExpress.getState().refreshDraft();
  });
}

/** Pay, with the voucher code typed and taken: ₱69.00 is ₱54.00. */
async function addVoucherOnPay() {
  jest.clearAllMocks();
  useVouchers.getState().reset();
  useNewTotals.getState().reset();
  server = expressVoucherServer();
  await openPricedExpress();
  server.wallet.add(ADDED.id);
  jest.mocked(api.addVoucherCode).mockResolvedValue({ voucher: { ...ADDED, expiresAt: "2099-01-01T00:00:00Z" }, issued: true });
  useExpress.setState({ step: "pay" });
  useExpress.getState().setTicked(true);
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);
  await renderScreen(<><PayStep /><PayFooter /></>);
  await fireEvent.press(screen.getByLabelText(/^Total: /));
  await fireEvent.changeText(screen.getByLabelText("Voucher code"), "TESTERS15");
  await fireEvent.press(screen.getByLabelText("Add code"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Send order · ₱54.00" })).toBeEnabled());
}

it("keeps the voucher and the lower total after a change of settings", async () => {
  await addVoucherOnPay();
  await changeCopies(2);
  expect(screen.getByRole("button", { name: "Send order · ₱54.00" })).toBeEnabled();
  expect(screen.queryByText(/The voucher you added/)).toBeNull();
});

it("a voucher that cannot be kept is said by the total, and the higher total agreed to, before Send order", async () => {
  await addVoucherOnPay();
  server.wallet.clear();
  await changeCopies(3);
  expect(screen.getByText(/The voucher you added is not on this order\. It may have expired/)).toBeTruthy();
  expect(screen.queryByLabelText("Try the voucher again")).toBeNull();
  expect(screen.getByRole("button", { name: "Send order · ₱69.00" })).toBeDisabled();
  await fireEvent.press(screen.getByText("I agree to the new total of ₱69.00"));
  expect(screen.getByRole("button", { name: "Send order · ₱69.00" })).toBeEnabled();
  expect(api.checkoutExpress).not.toHaveBeenCalled();
});

it("Try again puts the voucher back when GRIDGO did not answer", async () => {
  await addVoucherOnPay();
  const offline = new TypeError("Network request failed");
  jest.mocked(api.applyCartVoucher).mockRejectedValueOnce(offline).mockRejectedValueOnce(offline);
  await changeCopies(4);
  expect(screen.getByRole("button", { name: "Send order · ₱69.00" })).toBeDisabled();
  await fireEvent.press(screen.getByLabelText("Try the voucher again"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Send order · ₱54.00" })).toBeEnabled());
  expect(screen.queryByText(/The voucher you added/)).toBeNull();
});
