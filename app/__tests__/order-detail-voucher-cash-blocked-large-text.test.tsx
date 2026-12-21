import { fireEvent, screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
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

// dev-vouchercash-20261218b at text 2.0, 360 wide: the folded Payment details line stopped at
// "Cannot be paid in cash …" and hid the amount, and the GRIDGO service fee read "₱7.5" over a
// lone "0". Every amount stays whole; the words around it wrap.
it("wraps the Payment details summary and never breaks the service fee", async () => {
  useOrderSections.setState((state) => ({ open: { ...state.open, payment: true } }));
  api.listOrderRefunds.mockResolvedValue([]);
  api.getOrder.mockResolvedValue(qaBlockedOrder());
  await renderScreen(<OrderDetailScreen />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

  const summary = await screen.findByTestId("fold-summary-payment");
  expect(summary.props.children).toMatch(/^Cannot be paid in cash · ₱23\.50/);
  expect(summary.props.numberOfLines).toBeUndefined();

  const fee = screen.getByTestId("service-fee-amount");
  expect(String(fee.props.className)).toContain("shrink-0");
  expect(screen.getByText("₱7.50").props.className).not.toMatch(/\bshrink\b/);
});
