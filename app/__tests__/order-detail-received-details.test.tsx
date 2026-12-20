import { cleanup, fireEvent, screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import { ORDER_SECTIONS_FOLDED, useOrderSections } from "@/store/orderSections";
import { useSurvey } from "@/store/survey";
import { completedOrder, receivedOrder } from "@/test/receivedOrder";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "ord_refund_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@/lib/api", () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ...require("@/test/orderScreenMocks").orderScreenApiMock(),
  getOrderCash: jest.fn(async () => null),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

afterEach(async () => {
  await cleanup();
  useOrderSections.setState({ open: ORDER_SECTIONS_FOLDED });
});

beforeEach(() => {
  useSurvey.getState().reset();
  api.listOrderRefunds.mockResolvedValue([]);
});

it("separates collected cash from the QR change and keeps the signed amount together", async () => {
  useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, payment: true } });
  api.getOrder.mockResolvedValue(completedOrder({
    cash: { method: "cash", status: "collected", version: 3 },
    paymentMethod: "cash",
    payments: {},
    totalMinor: 10150,
    deliveryFeeMinor: 8900,
    voucherDiscountMinor: 200,
    supplementalTotalMinor: 7250,
    changeRequests: [{
      id: "change_1", orderId: "ord_refund_1", lineItemId: null, version: 3,
      status: "applied", totalMinor: 7250, createdAt: "2026-09-27T08:00:00Z", reason: "New size",
    }],
  }));
  await renderScreen(<OrderDetailScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: /^View details\./ }));

  const change = await screen.findByText("+₱72.50");
  expect(change.parent?.props.className.split(" ")).toContain("flex-wrap");
  expect(change.props.className.split(" ")).not.toContain("shrink");
  expect(screen.getByRole("button", {
    name: "Payment details. Paid ₱101.50 in cash on delivery · ₱72.50 by QR · Total ₱174.00",
  })).toBeTruthy();
  expect(screen.getByText("₱101.50")).toBeTruthy();
  expect(screen.getByText("₱174.00")).toBeTruthy();
  expect(screen.getByText(/The checkout total was ₱101.50/)).toBeTruthy();
});

it("puts the history, specifications, artwork and payment one tap away under View details", async () => {
  api.getOrder.mockResolvedValue(receivedOrder());
  await renderScreen(<OrderDetailScreen />);

  await fireEvent.press(await screen.findByRole("button", { name: /^View details\./ }));

  expect(await screen.findByText("Specifications")).toBeTruthy();
  expect(screen.getByText("Artwork and references")).toBeTruthy();
  expect(screen.getByText("Payment details")).toBeTruthy();
  expect(screen.getByText("Full history")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^View details\./ }).props.accessibilityState).toEqual({
    expanded: true,
  });
  // Opening the record does not open help.
  expect(screen.queryByText("Message GRIDGO")).toBeNull();
});
