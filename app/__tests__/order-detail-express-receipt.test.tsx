import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderDetailScreen from "@/app/order/[id]";
import type { Order } from "@/lib/api";
import { checkedRejection, REASON, releasedRejection } from "@/test/receiptRejectionFixtures";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
import { resetServerClock } from "@/lib/serverClock";
import { useOrderSections } from "@/store/orderSections";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  // Order details, opened from the Express screen.
  useLocalSearchParams: () => ({ id: "order_1", full: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })) }));
jest.mock("@/lib/osrm", () => ({ ...jest.requireActual("@/lib/osrm"), fetchRoute: jest.fn(async () => ({ routed: false, coordinates: [] })) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getOrderHandover: jest.fn(async () => null),
  getTaxonomy: jest.fn(async () => ({ categories: [], materials: [], finishes: [] })),
  listCatalog: jest.fn(async () => []),
  listZones: jest.fn(async () => []),
  listIssues: jest.fn(async () => []),
  listOrderRefunds: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({ issueWindowHours: 24, serviceFeeRateBps: 0, deliveryFeeBands: [] })),
  getRiderTracking: jest.fn(async () => ({ ping: null, tracking: null })),
  getFileDownloadUrl: jest.fn(async () => { throw new Error("no file"); }),
  submitPayment: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

// gridgo-api#573: the order screen leads to the new receipt, never the installment route
// that refuses accept-first orders. One press per file: it goes last.

function withRecord(order: Order): Order {
  return {
    ...order,
    title: "Thesis chapter 2",
    quantity: 1,
    createdAt: "2026-12-06T01:00:00.000Z",
    updatedAt: "2026-12-06T01:10:00.000Z",
    timeline: [],
    artworkFileIds: [],
  } as Order;
}

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
        {children}
      </SafeAreaProvider>
    ),
  });
}

beforeEach(() => {
  useOrderSections.setState({ open: { artwork: false, payment: false, approval: false, history: false, specifications: false } });
  mockPush.mockClear();
  resetServerClock(0, true);
});

it("checked receipt rejected: the reason and the deadline, not the ordinary payment panel", async () => {
  api.getOrder.mockResolvedValue(withRecord(checkedRejection()));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByText("Payment not confirmed")).toBeTruthy();
  expect(screen.getByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText(/^Send a new receipt before /)).toBeTruthy();
  expect(screen.queryByText("Show payment QR")).toBeNull();
});

// Review finding 4: the legacy installment form never shows for an accept-first order.
it("checked receipt past GRIDGO's deadline, before the sweep: its own state, not the ordinary form", async () => {
  api.getOrder.mockResolvedValue(withRecord(checkedRejection(-1)));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByText("Time to send a receipt ran out")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
  expect(screen.queryByText("Show payment QR")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send a new receipt" })).toBeNull();
});

it("a first accept-first payment is finished on the Express screen, not the ordinary form", async () => {
  api.getOrder.mockResolvedValue(withRecord(acceptedOrder([QR_OPTION])));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByRole("button", { name: "Finish paying" })).toBeTruthy();
  expect(screen.queryByText("Show payment QR")).toBeNull();
});

it("a page left open across GRIDGO's deadline moves to the expired state at the deadline", async () => {
  api.getOrder.mockResolvedValue(withRecord(checkedRejection(1)));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByRole("button", { name: "Send a new receipt" })).toBeTruthy();
  expect(await screen.findByText("Time to send a receipt ran out", {}, { timeout: 4000 })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send a new receipt" })).toBeNull();
});

// Confirmation round, finding 4: a slow read whose deadline lands already past is expired at once.
it("a deadline that arrives already past shows the expired state immediately", async () => {
  let answer: (order: Order) => void = () => undefined;
  api.getOrder.mockImplementation(() => new Promise<Order>((resolve) => { answer = resolve; }));
  await renderInSafeArea(<OrderDetailScreen />);
  // While the read was slow, GRIDGO's time moved ten minutes on, past the window it then reports.
  resetServerClock(10 * 60_000, true);
  answer(withRecord(checkedRejection(60)));
  expect(await screen.findByText("Time to send a receipt ran out")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send a new receipt" })).toBeNull();
});

// Confirmation round, finding 6: a kept receipt on the order screen is the reconciliation state.
it("a receipt kept for Operations: the reconciliation state, never Pay or nothing charged", async () => {
  const order = checkedRejection(-1);
  const express = order.expressOrder!;
  api.getOrder.mockResolvedValue(withRecord({ ...order, expressOrder: { ...express, payment: { ...express.payment!, lateReceipt: { at: "x", reason: "expired", status: "ops_review" } } } } as Order));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByText("GRIDGO is checking the receipt you sent")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Finish paying" })).toBeNull();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
});

it("instant receipt rejected: Send a new receipt opens the Express receipt form", async () => {
  api.getOrder.mockResolvedValue(withRecord(releasedRejection("production")));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText("The shop is working on it. Pickup waits until GRIDGO confirms your payment.")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Send a new receipt" }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1", receipt: "1", from: "order" } });
});
