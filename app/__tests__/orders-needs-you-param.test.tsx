import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrdersScreen from "@/app/(tabs)/orders";
import { clearRecentOrders } from "@/lib/recentOrders";
import { resetServerClock } from "@/lib/serverClock";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ filter: "needs_you", at: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

const mockOrders: { states: string[] } = { states: [] };
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () =>
      mockOrders.states.map((state, index) => ({
        id: `ord_${index}`,
        title: `Job ${index}`,
        state: state === "expired_pay" ? "awaiting_initial_payment" : state,
        fulfillmentMode: "delivery",
        createdAt: "2026-09-01T00:00:00Z",
        updatedAt: "2026-09-01T00:00:00Z",
        ...(state === "expired_pay"
          ? {
              payments: { initial: { amountMinor: 690, status: "not_submitted" } },
              expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy: "2026-01-01T00:00:00Z" },
            }
          : {}),
      })),
    ),
    listCatalog: jest.fn(async () => []),
  };
});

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

beforeEach(() => {
  clearRecentOrders();
  resetServerClock(0, true);
  mockOrders.states = ["client_correction", "client_correction", "production", "production"];
});

// Review of #555 (B3): Home's "N more jobs need you" lands on those jobs, whatever the tab was left on.
it("opens on the needs-you filter when Home asks for it", async () => {
  await renderInSafeArea(<OrdersScreen />);
  const chip = await screen.findByRole("button", { name: /^Needs you, 2 jobs$/ });
  expect(chip.props.accessibilityState).toMatchObject({ selected: true });
});

// Review of #555 (B3): the chip counts what Home counts — an Express payment past its minutes is not waiting on the client.
it("leaves an expired Express payment out of Needs you", async () => {
  mockOrders.states = ["client_correction", "expired_pay", "production", "production"];
  await renderInSafeArea(<OrdersScreen />);
  expect(await screen.findByRole("button", { name: /^Needs you, 1 job$/ })).toBeTruthy();
  expect(screen.queryByText("Job 1")).toBeNull();
});

// Review of #555 (B3): with fewer than four jobs there is no filter bar, so the filter Home applied must be clearable.
it("lets a small account clear the filter Home applied", async () => {
  mockOrders.states = ["client_correction", "client_correction", "production"];
  await renderInSafeArea(<OrdersScreen />);
  expect(await screen.findByText("Job 0")).toBeTruthy();
  expect(screen.queryByText("Job 2")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Show all jobs" }));
  expect(await screen.findByText("Job 2")).toBeTruthy();
});
