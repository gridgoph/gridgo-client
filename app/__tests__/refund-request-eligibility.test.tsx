import { act, fireEvent, screen } from "@testing-library/react-native";

import RefundRequestScreen from "@/app/order/refund-request";
import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { useRefundDraft } from "@/store/refundDraft";
import { refund, refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockOrderId: string | undefined;
const mockReplace = jest.fn();
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ orderId: mockOrderId }),
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(), listOrderRefunds: jest.fn(), getCancellationQuote: jest.fn(), requestRefund: jest.fn(),
}));

const order = refundOrder();
beforeEach(() => {
  jest.clearAllMocks();
  useRefundDraft.getState().reset();
  mockOrderId = order.id;
  jest.mocked(api.getOrder).mockResolvedValue(order);
  jest.mocked(api.listOrderRefunds).mockResolvedValue([]);
});
afterEach(() => {
  resetServerClock(0, false);
  jest.useRealTimers();
});

it("returns to Orders when the request has no order ID", async () => {
  mockOrderId = undefined;
  await renderScreen(<RefundRequestScreen />);
  expect(screen.getByRole("button", { name: "Go to Orders" })).toBeEnabled();
  expect(api.getOrder).not.toHaveBeenCalled();
});

it("distinguishes a receipt awaiting review from no online refund", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(refundOrder({
    payments: { initial: { ...order.payments!.initial!, status: "pending_confirmation" } },
  }));
  await renderScreen(<RefundRequestScreen />);
  expect(await screen.findByText("Checking payment")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "View this order" })).toBeEnabled();
  expect(api.getCancellationQuote).not.toHaveBeenCalled();
});

it("uses the open request for this order even when an unrelated record comes first", async () => {
  jest.mocked(api.listOrderRefunds).mockResolvedValue([refund({ id: "other", orderId: "other" }), refund()]);
  await renderScreen(<RefundRequestScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "View refund" }));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/refund", params: { orderId: order.id, refundId: "refund_1" } });
  expect(api.getCancellationQuote).not.toHaveBeenCalled();
});

it("switches an old cancellation draft to an issue after delivery and closes on GRIDGO time", async () => {
  jest.useFakeTimers();
  resetServerClock(90_000);
  useRefundDraft.setState({ scope: "request:" + order.id, kind: "cancellation" });
  jest.mocked(api.getOrder).mockResolvedValue(refundOrder({
    state: "issue_window_open",
    issueWindowExpiresAt: new Date(Date.now() + 100_000).toISOString(),
  }));
  await renderScreen(<RefundRequestScreen />);
  expect(await screen.findByText("What happened?")).toBeOnTheScreen();
  expect(screen.queryByRole("radio", { name: "Cancel order" })).toBeNull();
  expect(api.getCancellationQuote).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(10_100); });
  expect(screen.getByText("Refund window closed")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeEnabled();
  expect(screen.queryByText("Add a photo")).toBeNull();
  expect(api.requestRefund).not.toHaveBeenCalled();
});
