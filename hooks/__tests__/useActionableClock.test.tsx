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
  return <Text>{needsClientNow(pay, clock) ? "asks" : "gone"}</Text>;
}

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
