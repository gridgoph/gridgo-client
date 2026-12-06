import { act, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrdersScreen from "@/app/(tabs)/orders";
import type { Order } from "@/lib/api";
import { liveGeneration } from "@/lib/live";
import { clearRecentOrders, useRecentOrderSnapshot } from "@/lib/recentOrders";
import { resetServerClock } from "@/lib/serverClock";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

const START = Date.parse("2026-12-06T03:00:00+08:00");
const job = (id: string, state: string) =>
  ({
    id, title: `Job ${id}`, state, fulfillmentMode: "delivery",
    createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
  }) as unknown as Order;
// Four jobs, so the filter bar and its chips are drawn.
const mockBase = [job("fix", "client_correction"), job("p1", "production"), job("p2", "production"), job("p3", "production")];
/** An unpaid Express order whose minutes end `ms` after START. */
const payDueAt = (ms: number) =>
  ({
    ...job("pay", "awaiting_initial_payment"),
    updatedAt: "2026-12-06T03:00:40+08:00",
    payments: { initial: { amountMinor: 690, status: "not_submitted" } },
    expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy: new Date(START + ms).toISOString() },
  }) as unknown as Order;

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listOrders: jest.fn(async () => mockBase),
  listCatalog: jest.fn(async () => []),
}));

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

/** The orders read lands with a new list, as a live refresh would deliver it. */
const deliver = (orders: Order[]) =>
  act(async () => {
    useRecentOrderSnapshot.setState({ owner: liveGeneration(), orders, stale: false });
  });
const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const needsYouChip = () => screen.getByRole("button", { name: /^Needs you, / });

beforeEach(() => {
  clearRecentOrders();
  resetServerClock(0, true);
  jest.useFakeTimers({ now: START });
});
afterEach(() => {
  jest.useRealTimers();
});

// Confirmation of #555 (B3): the chip shares Home's clock, so a payment that lands between the slow ticks
// leaves Needs you at its own deadline, and one that lands already expired is never counted.
it("drops a payment that arrived between ticks from Needs you as its window closes", async () => {
  await renderInSafeArea(<OrdersScreen />);
  await advance(40_000);
  await deliver([...mockBase, payDueAt(41_000)]);
  expect(needsYouChip().props.accessibilityLabel).toBe("Needs you, 2 jobs");
  await advance(1_001);
  expect(needsYouChip().props.accessibilityLabel).toBe("Needs you, 1 job");
});

it("never counts a payment that arrives already past its deadline", async () => {
  await renderInSafeArea(<OrdersScreen />);
  await advance(42_000);
  await deliver([...mockBase, payDueAt(41_000)]);
  expect(needsYouChip().props.accessibilityLabel).toBe("Needs you, 1 job");
});
