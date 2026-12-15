import { fireEvent, screen } from "@testing-library/react-native";
import { IssueWindowCard } from "@/components/IssueWindowCard";
import { OrderNotices } from "@/components/OrderNotices";
import { RefundOrderCard } from "@/components/refund/RefundOrderCard";
import { resetServerClock } from "@/lib/serverClock";
import { receivedOrder } from "@/test/receivedOrder";
import { refundOrder, refund } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listIssues: jest.fn(async () => []),
}));

it("does not confirm or accept another report at expiry while the server refreshes", async () => {
  resetServerClock();
  const onRefresh = jest.fn();
  const order = receivedOrder({ heldPayment: {
    status: "held", releaseDueAt: new Date(Date.now() - 1).toISOString(), releasedBy: null, releasedAt: null,
  } });
  await renderScreen(<IssueWindowCard order={order} onUpdated={jest.fn()} onRefresh={onRefresh} />);
  expect(await screen.findByText("Check window ended")).toBeTruthy();
  expect(screen.queryByText("Got it")).toBeNull();
  expect(screen.queryByText("Report a problem")).toBeNull();
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

it("labels test refunds and keeps the placed order snapshot after a switch rollback", async () => {
  const order = refundOrder({
    heldPayment: { status: "refunded", simulated: true, releaseDueAt: null, releasedBy: null, releasedAt: null },
    bigOrder: { isBigOrder: true, flaggedAt: "", status: "pending_review", triggers: [
      { serviceName: "Plans", limitUnit: "sheets", orderedQuantity: 100, limitQuantity: 100 },
    ] },
  });
  await renderScreen(<OrderNotices order={order} compact />);
  expect(screen.getByText("Test order · Refunded")).toBeTruthy();
  expect(screen.getByText("Big order · Plans · 100 sheets")).toBeTruthy();
});

it("opens the existing receiving QR form for the correct automatic refund", async () => {
  const order = refundOrder({
    heldPayment: { status: "refund_pending", releaseDueAt: null, releasedBy: null, releasedAt: null },
  });
  const request = refund({ reason: "The shop could not fulfil this order. Return the full verified collection.", destination: null });
  await renderScreen(<RefundOrderCard order={order} refund={request} onOpen={jest.fn()} />);
  fireEvent.press(screen.getByText("Add receiving QR"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/order/refund-account", params: { orderId: order.id, refundId: request.id } });
});
