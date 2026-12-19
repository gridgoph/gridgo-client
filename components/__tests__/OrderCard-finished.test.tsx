import { render, screen } from "@testing-library/react-native";

import { OrderCard } from "@/components/OrderCard";
import type { Order } from "@/lib/api";
import { finishedAtLabel } from "@/lib/orderFinish";

const HOUR = 3_600_000;
const DELIVERED_AT = new Date(Date.now() - 2 * HOUR).toISOString();
// Tomorrow: the promise the order beat, still in the future when the order is done.
const PROMISE = new Date(Date.now() + 20 * HOUR).toISOString();

/** Astra's COD order 885C-48C8-B10B as the client reads it once paid out (client 7be65a63, API d46af1e3). */
function order(partial: Partial<Order> = {}): Order {
  return {
    id: "885c48c8-b10b-4000-8000-000000000001", title: "COD flyers", state: "payout_released", quantity: 100, size: "A5",
    material: "", totalMinor: 120000, paymentMethod: "cash_on_delivery", fulfillmentMode: "delivery",
    promiseBy: PROMISE, readyEarly: true, readyLabel: "Ready early",
    tracker: {
      version: 1, status: "delivered", readyBy: PROMISE,
      steps: [
        { key: "sent", status: "done", at: "2026-12-17T00:00:00.000Z" },
        { key: "ready", status: "done", at: new Date(Date.now() - 5 * HOUR).toISOString() },
        { key: "delivered", status: "done", at: DELIVERED_AT },
      ],
    },
    timeline: [], createdAt: "2026-12-17T00:00:00.000Z", updatedAt: DELIVERED_AT,
    ...partial,
  } as Order;
}

for (const state of ["payout_released", "completed", "issue_window_open", "delivered"]) {
  it(`a ${state} order says when it was delivered, never Ready early or a ready time to come`, async () => {
    const view = await render(<OrderCard order={order({ state })} onPress={() => undefined} />);
    expect(screen.getByTestId("order-card-finished")).toHaveTextContent(`Delivered ${finishedAtLabel(DELIVERED_AT)}`);
    expect(screen.queryByText("Ready early")).toBeNull();
    expect(screen.queryByText(/^Ready by/)).toBeNull();
    expect(screen.queryByText(/tomorrow/i)).toBeNull();
    await view.unmount();
  });
}

it("a collected Express order says when it was collected, not its ready clock", async () => {
  const at = new Date(Date.now() - HOUR).toISOString();
  const view = await render(
    <OrderCard
      order={order({
        state: "completed", orderType: "express", fulfillmentMode: "pickup",
        expressOrder: { status: "picked_up", pickedUpAt: at } as never,
        tracker: { version: 1, status: "picked_up", readyBy: PROMISE, steps: [{ key: "picked_up", status: "done", at }] },
      })}
      onPress={() => undefined}
    />,
  );
  expect(screen.getByTestId("order-card-finished")).toHaveTextContent(`Collected ${finishedAtLabel(at)}`);
  expect(screen.queryByText(/^Ready/)).toBeNull();
  await view.unmount();
});

it("a cancelled order or a refunded one carries no ready time and no Ready early", async () => {
  const at = new Date(Date.now() - HOUR).toISOString();
  for (const partial of [
    { state: "cancelled", cancelledAt: at, tracker: undefined },
    { state: "cancelled", refundDisposition: "cancelled", tracker: undefined, timeline: [{ at, state: "cancelled", note: "" }] },
  ] as Partial<Order>[]) {
    const view = await render(<OrderCard order={order(partial)} onPress={() => undefined} />);
    expect(screen.getByTestId("order-card-finished")).toHaveTextContent(`Cancelled ${finishedAtLabel(at)}`);
    expect(screen.queryByText("Ready early")).toBeNull();
    expect(screen.queryByText(/^Ready by/)).toBeNull();
    await view.unmount();
  }
});

it("a completed order with a partial refund still says when it was delivered", async () => {
  const view = await render(<OrderCard order={order({ state: "completed", refundDisposition: "fulfilled_with_refund" })} onPress={() => undefined} />);
  expect(screen.getByTestId("order-card-finished")).toHaveTextContent(`Delivered ${finishedAtLabel(DELIVERED_AT)}`);
  expect(screen.queryByText("Ready early")).toBeNull();
  await view.unmount();
});

it("an order still printing keeps Ready early and its ready time", async () => {
  const view = await render(<OrderCard order={order({ state: "ready_for_dispatch", tracker: undefined })} onPress={() => undefined} />);
  expect(screen.getByText("Ready early")).toBeTruthy();
  expect(screen.getByText(/^Ready by/)).toBeTruthy();
  expect(screen.queryByTestId("order-card-finished")).toBeNull();
  await view.unmount();
});
