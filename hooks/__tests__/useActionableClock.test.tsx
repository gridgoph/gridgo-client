import { act, render } from "@testing-library/react-native";
import { Profiler } from "react";
import { Text } from "react-native";

import { useActionableClock } from "@/hooks/useActionableClock";
import { needsClientNow } from "@/lib/actionable";
import type { Order } from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";

const START = Date.parse("2026-12-06T03:39:58+08:00");
const pay = {
  id: "pay",
  title: "Docs",
  state: "awaiting_initial_payment",
  createdAt: "2026-12-06T03:00:00+08:00",
  updatedAt: "2026-12-06T03:00:00+08:00",
  timeline: [],
  payments: { initial: { amountMinor: 690, status: "not_submitted" } },
  expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy: "2026-12-06T03:40:00+08:00" },
} as unknown as Order;

function Host({ orders }: { orders: Order[] }) {
  const clock = useActionableClock(orders);
  return <Text>{orders.some((order) => needsClientNow(order, clock)) ? "asks" : "gone"}</Text>;
}

/** The same unpaid Express order, due `ms` after START. */
const payDueAt = (ms: number) =>
  ({ ...pay, expressOrder: { ...pay.expressOrder, payBy: new Date(START + ms).toISOString() } }) as Order;

// Review of #555 (B3): Home stops asking for an Express payment the moment its window closes,
// not on the next minute tick, and an idle Home still does not render each second.
it("wakes once at the deadline, on GRIDGO's time", async () => {
  jest.useFakeTimers({ now: START });
  resetServerClock(0, true);
  try {
    const commits = jest.fn();
    const view = await render(
      <Profiler id="home" onRender={commits}>
        <Host orders={[pay]} />
      </Profiler>,
    );
    expect(view.getByText("asks")).toBeTruthy();
    const settled = commits.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(commits.mock.calls.length - settled).toBe(0);
    await act(async () => {
      jest.advanceTimersByTime(1_500);
    });
    expect(view.getByText("gone")).toBeTruthy();
    const after = commits.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(commits.mock.calls.length - after).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

// Confirmation of #555 (B3): a row that lands between the slow ticks is judged on GRIDGO's time now,
// and its deadline wake counts from the moment it is armed, never from the last minute tick.
it("wakes at the deadline of a row that arrives between ticks", async () => {
  jest.useFakeTimers({ now: START });
  resetServerClock(0, true);
  try {
    const view = await render(<Host orders={[]} />);
    await act(async () => {
      jest.advanceTimersByTime(40_000);
    });
    await view.rerender(<Host orders={[payDueAt(41_000)]} />);
    expect(view.getByText("asks")).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(1_001);
    });
    expect(view.getByText("gone")).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

it("never asks for a row that arrives already past its deadline", async () => {
  jest.useFakeTimers({ now: START });
  resetServerClock(0, true);
  try {
    const view = await render(<Host orders={[]} />);
    await act(async () => {
      jest.advanceTimersByTime(42_000);
    });
    await view.rerender(<Host orders={[payDueAt(41_000)]} />);
    expect(view.getByText("gone")).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

// Final confirmation of #555 (B3): a later API Date header can move GRIDGO's time backwards after the wake
// is armed. The early wake must arm again for what is left, not leave the payment open until a slow tick.
it("arms again when GRIDGO's time is corrected backwards after the wake was set", async () => {
  jest.useFakeTimers({ now: START });
  resetServerClock(1_500, true);
  try {
    const view = await render(<Host orders={[payDueAt(41_000)]} />);
    expect(view.getByText("asks")).toBeTruthy();
    resetServerClock(0, true);
    await act(async () => {
      jest.advanceTimersByTime(41_001);
    });
    expect(view.getByText("gone")).toBeTruthy();
  } finally {
    jest.useRealTimers();
    resetServerClock(0, true);
  }
});
