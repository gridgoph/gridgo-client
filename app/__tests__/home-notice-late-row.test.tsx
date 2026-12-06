import { act, render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import HomeScreen from "@/app/(tabs)/home";
import type { Order } from "@/lib/api";
import { liveGeneration } from "@/lib/live";
import { clearRecentOrders, useRecentOrderSnapshot } from "@/lib/recentOrders";
import { resetServerClock } from "@/lib/serverClock";
import { useCart } from "@/store/cart";
import { useHomeLayout } from "@/store/homeLayout";
import { useHomeSummary } from "@/store/homeSummary";
import { usePushPrompt } from "@/store/pushPrompt";
import { useSession } from "@/store/session";

const mockPush = jest.fn();
const mockNavigate = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: mockPush, replace: jest.fn(), back: jest.fn(), navigate: mockNavigate },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), navigate: mockNavigate }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

// The legal notice stands in for "the slot's fallback notice": its own store is tested elsewhere.
jest.mock("@/components/legal/LegalNoticeBanner", () => ({
  LegalNoticeBanner: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return <Text>Legal notice</Text>;
  },
  useLegalNoticeShowing: () => true,
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () => []),
    listCatalog: jest.fn(async () => []),
    getProductCategories: jest.fn(async () => []),
    getCart: jest.fn(async () => null),
    getHomeSummary: jest.fn(async () => null),
    getFeaturedPrints: jest.fn(async () => ({ items: [] })),
    saveAccountThemePreference: jest.fn(async (value: string) => value),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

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
  mockPush.mockClear();
  useHomeLayout.setState({ notice: null, featuredCount: null });
  usePushPrompt.setState({ ordersSeen: null });
  api.getFeaturedPrints.mockReset();
  api.getFeaturedPrints.mockResolvedValue({ items: [] });
  useHomeSummary.getState().clear();
  api.listOrders.mockReset();
  api.listOrders.mockResolvedValue([]);
  api.getHomeSummary.mockReset();
  api.getHomeSummary.mockRejectedValue(new Error("offline"));
  useCart.getState().reset();
  useSession.setState({
    user: {
      id: "user_1",
      name: "Rina Cruz",
      email: "rina@example.com",
      role: "client",
      accountType: "business",
      orgName: "Cruz Signs",
    },
    token: "tok_test",
  } as never);
});


const mockResume: { view: { title: string; line: string; orderId: string } | null } = { view: null };
jest.mock("@/components/PickerResumeCard", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return {
    usePickerResumeCard: () => mockResume.view,
    PickerResumeCard: ({ view }: { view: { title: string } }) => <Text>{view.title}</Text>,
  };
});


// Home is drawn on the real clock, then the clock is held from START, a moment later.
let START = 0;
const correction = {
  id: "ord_fix", title: "Flyers to fix", state: "client_correction", fulfillmentMode: "delivery",
  createdAt: "2026-09-01T00:00:00Z", updatedAt: "2026-09-01T00:00:00Z",
} as unknown as Order;
/** An unpaid Express order whose minutes end `ms` after START. */
const payDueAt = (ms: number) =>
  ({
    id: "ord_pay", title: "Docs to pay", state: "awaiting_initial_payment", fulfillmentMode: "pickup",
    createdAt: "2026-09-02T00:00:00Z", updatedAt: "2026-12-06T03:00:40+08:00",
    payments: { initial: { amountMinor: 690, status: "not_submitted" } },
    expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy: new Date(START + ms).toISOString() },
  }) as unknown as Order;

/** The orders read lands with a new list, as a live refresh would deliver it. */
const deliver = (orders: Order[]) =>
  act(async () => {
    useRecentOrderSnapshot.setState({ owner: liveGeneration(), orders, stale: false });
  });
const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const noticeText = () => within(screen.getByTestId("home-notice"));

beforeEach(() => {
  mockResume.view = null;
  resetServerClock(0, true);
  api.listOrders.mockResolvedValue([correction]);
});
afterEach(() => {
  jest.useRealTimers();
});

// Confirmation of #555 (B3): a payment that lands between Home's slow ticks lets go at its own deadline,
// counted from the moment it arrived, not from the last minute tick.
it("lets go of a payment that arrived between ticks as its window closes", async () => {
  await renderInSafeArea(<HomeScreen />);
  expect(await screen.findByText(/Flyers to fix/)).toBeTruthy();
  START = Date.now() + 1_000;
  jest.useFakeTimers({ now: START });
  await advance(40_000);
  await deliver([correction, payDueAt(41_000)]);
  expect(noticeText().getByText(/Docs to pay/)).toBeTruthy();
  await advance(1_001);
  expect(noticeText().getByText(/Flyers to fix/)).toBeTruthy();
  expect(noticeText().queryByText(/Docs to pay/)).toBeNull();
});

it("never leads with a payment that arrives already past its deadline", async () => {
  await renderInSafeArea(<HomeScreen />);
  expect(await screen.findByText(/Flyers to fix/)).toBeTruthy();
  START = Date.now() + 1_000;
  jest.useFakeTimers({ now: START });
  await advance(42_000);
  await deliver([correction, payDueAt(41_000)]);
  expect(noticeText().getByText(/Flyers to fix/)).toBeTruthy();
  expect(noticeText().queryByText(/Docs to pay/)).toBeNull();
});
