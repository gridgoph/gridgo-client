import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderDetailScreen from "@/app/order/[id]";
import type { Order } from "@/lib/api";
import { checkedRejection, REASON, releasedRejection } from "@/test/receiptRejectionFixtures";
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
});

it("checked receipt rejected: the reason and the deadline, not the ordinary payment panel", async () => {
  api.getOrder.mockResolvedValue(withRecord(checkedRejection()));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByText("Payment not confirmed")).toBeTruthy();
  expect(screen.getByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText(/^Send a new receipt before /)).toBeTruthy();
  expect(screen.queryByText("Show payment QR")).toBeNull();
});

it("instant receipt rejected: Send a new receipt opens the Express receipt form", async () => {
  api.getOrder.mockResolvedValue(withRecord(releasedRejection("production")));
  await renderInSafeArea(<OrderDetailScreen />);
  expect(await screen.findByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText(/The shop keeps printing/)).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Send a new receipt" }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1", receipt: "1" } });
});
