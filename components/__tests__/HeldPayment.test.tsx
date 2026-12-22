import { act, fireEvent, screen } from "@testing-library/react-native";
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
  expect(screen.queryByTestId("issue-window-countdown")).toBeNull();
  fireEvent.press(screen.getByText("Refresh"));
  expect(onRefresh).toHaveBeenCalledTimes(2);
});

it("closes the action when the live countdown elapses and refreshes once", async () => {
  jest.useFakeTimers();
  try {
    resetServerClock();
    const onRefresh = jest.fn();
    const order = receivedOrder({ heldPayment: {
      status: "held", releaseDueAt: new Date(Date.now() + 2000).toISOString(), releasedBy: null, releasedAt: null,
    } });
    await renderScreen(<IssueWindowCard order={order} onUpdated={jest.fn()} onRefresh={onRefresh} />);
    expect(screen.getByText("Got it")).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(screen.getByText("Check window ended")).toBeTruthy();
    expect(screen.queryByText("Got it")).toBeNull();
    expect(onRefresh).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

it("labels test refunds and keeps the placed order snapshot after a switch rollback", async () => {
  const order = refundOrder({
    heldPayment: { status: "refunded", simulated: true, releaseDueAt: null, releasedBy: null, releasedAt: null },
    bigOrder: { isBigOrder: true, flaggedAt: "", status: "pending_review", triggers: [
      { serviceId: "ap_plans", subcategoryCode: "blueprint_cad_plotting", express: "plans",
        serviceName: "Plans", limitUnit: "sheets", orderedQuantity: 100, limitQuantity: 100 },
    ] },
  });
  await renderScreen(<OrderNotices order={order} compact />);
  expect(screen.getByText("Test order · Refunded")).toBeTruthy();
  expect(screen.getByText("Big order · Plans · 100 sheets")).toBeTruthy();
});

it.each(["requested", "reviewed", "approved", "destination_review"])("opens the receiving QR form for automatic refunds in %s", async (status) => {
  const order = refundOrder({
    heldPayment: { status: "refund_pending", releaseDueAt: null, releasedBy: null, releasedAt: null },
  });
  const request = refund({ status, reason: "The shop could not fulfil this order. Return the full verified collection.", destination: null });
  await renderScreen(<RefundOrderCard order={order} refund={request} onOpen={jest.fn()} />);
  mockPush.mockClear();
  fireEvent.press(screen.getByText("Add receiving QR"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/order/refund-account", params: { orderId: order.id, refundId: request.id } });
});

it("refreshes a stale held order once per due time, even when polling replaces the callback", async () => {
  resetServerClock();
  const refresh = jest.fn();
  const renderAt = (deadline: number) => (
    <IssueWindowCard
      order={receivedOrder({ heldPayment: {
        status: "held", releaseDueAt: new Date(deadline).toISOString(), releasedBy: null, releasedAt: null,
      } })}
      onUpdated={jest.fn()}
      onRefresh={() => refresh()}
    />
  );
  const due = Date.now() - 60_000;
  const view = await renderScreen(renderAt(due));
  await view.rerender(renderAt(due));
  expect(refresh).toHaveBeenCalledTimes(1);
  await view.rerender(renderAt(due + 30_000));
  expect(refresh).toHaveBeenCalledTimes(2);
});
