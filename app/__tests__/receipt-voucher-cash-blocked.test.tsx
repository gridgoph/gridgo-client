import { screen } from "@testing-library/react-native";

import OrderReceiptScreen from "@/app/order/receipt";
import * as api from "@/lib/api";
import { VOUCHER_CASH_BLOCKED_TITLE, VOUCHER_CASH_WAIT_LINE } from "@/lib/voucherCashBlocked";
import { CHECKOUT_SETTINGS, renderInSafeArea } from "@/test/checkoutFixtures";
import { qaBlockedOrder } from "@/test/voucherCashBlockedFixtures";
import { placed } from "@/test/voucherPlaceHarness";

jest.mock("expo-router", () => ({
  useNavigation: () => ({ addListener: () => () => undefined }),
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
  useLocalSearchParams: () => ({ orderId: "order_1" }),
  useFocusEffect: (effect: () => void) => { const { useEffect } = jest.requireActual("react"); useEffect(effect, [effect]); },
  Stack: { Screen: () => null },
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getInvoice: jest.fn(), getOrder: jest.fn(), getSettings: jest.fn() }));

// dev-vouchercash-20261218 failure 1: the receipt (and its fallback built from the order when the
// invoice read fails) said "Waiting on your QR receipt" for an order the client must not pay.
it.each([
  ["the issued invoice", () => placed().invoice],
  ["the fallback built from the order", () => null],
])("says the order cannot be paid in cash on %s", async (_name, invoice) => {
  jest.mocked(api.getInvoice).mockResolvedValue(invoice() as api.Invoice);
  jest.mocked(api.getOrder).mockResolvedValue(qaBlockedOrder());
  jest.mocked(api.getSettings).mockResolvedValue(CHECKOUT_SETTINGS);
  await renderInSafeArea(<OrderReceiptScreen />);
  expect(await screen.findByText(VOUCHER_CASH_WAIT_LINE)).toBeTruthy();
  expect(screen.getByText(VOUCHER_CASH_BLOCKED_TITLE)).toBeTruthy();
  expect(screen.queryByText("Waiting on your QR receipt")).toBeNull();
  expect(screen.queryByText(/not collected yet/)).toBeNull();
});
