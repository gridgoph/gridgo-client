import { screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import { renderScreen } from "@/test/renderScreen";
import { blockedOrder, CLOSE_MESSAGE } from "@/test/voucherCashBlockedFixtures";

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

// Order details of an order that cannot be paid in cash, once GRIDGO opened its recovery: the
// message and Close order, not the recovery card's "full refund" of money never paid. Render-only.
it("offers closing the order instead of the recovery card's choices", async () => {
  api.listOrderRefunds.mockResolvedValue([]);
  api.getOrder.mockResolvedValue(
    blockedOrder({
      pin: true,
      nextStep: "client_closes_order",
      overrides: {
        shopRecovery: {
          id: "recovery_1", status: "awaiting_client", fault: "gridgo", createdAt: "2026-12-18T00:00:00Z",
          refundRequestId: null, replacement: null, canAccept: false, canRefund: true,
        },
      },
    }),
  );
  await renderScreen(<OrderDetailScreen />);
  expect(await screen.findByText(CLOSE_MESSAGE)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Close order" })).toBeTruthy();
  expect(screen.queryByText("Get a full refund")).toBeNull();
  expect(screen.queryByText("Pickup code")).toBeNull();
  expect(screen.queryByText(/482/)).toBeNull();
  expect(screen.queryByText(/cash on counter/)).toBeNull();
  expect(screen.queryByText("Cash not paid yet")).toBeNull();
});
