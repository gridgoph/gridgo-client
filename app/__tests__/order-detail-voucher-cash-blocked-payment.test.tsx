import { fireEvent, screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import { VOUCHER_CASH_WAIT_LINE } from "@/lib/voucherCashBlocked";
import { useOrderSections } from "@/store/orderSections";
import { renderScreen } from "@/test/renderScreen";
import { qaBlockedOrder } from "@/test/voucherCashBlockedFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "order_1", full: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock("@/lib/api", () => require("@/test/orderScreenMocks").orderScreenApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

// dev-vouchercash-20261218 failure 1: Latest progress said "Waiting for payment" and Payment
// details "Pay in full · Not paid yet" on an order the client must not pay. Render-only.
it("carries the blocked status and GRIDGO's instruction through Latest progress and Payment details", async () => {
  useOrderSections.setState((state) => ({ open: { ...state.open, payment: true } }));
  api.listOrderRefunds.mockResolvedValue([]);
  api.getOrder.mockResolvedValue(qaBlockedOrder());
  await renderScreen(<OrderDetailScreen />);
  expect(await screen.findByText(VOUCHER_CASH_WAIT_LINE)).toBeTruthy();
  expect(screen.queryByText("Waiting for payment")).toBeNull();
  await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
  expect(screen.getByText(VOUCHER_CASH_WAIT_LINE)).toBeTruthy();
  expect(screen.getByTestId("payment-cash-blocked")).toBeTruthy();
  expect(screen.queryByText("Waiting for payment")).toBeNull();
  expect(screen.queryByText(/Not paid yet/)).toBeNull();
  expect(screen.queryByText(/Pay in full/)).toBeNull();
  expect(screen.queryByText("Ready for pickup")).toBeNull();
});
