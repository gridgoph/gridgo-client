import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderDetailScreen from "@/app/order/[id]";
import type { Order } from "@/lib/api";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
import { resetServerClock } from "@/lib/serverClock";
import { useOrderSections } from "@/store/orderSections";

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: mockBack, canGoBack: () => true }),
  Stack: { Screen: () => null },
  // Order details, opened from the Express screen.
  useLocalSearchParams: () => ({ id: "order_1", full: "1", from: "express" }),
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

// Review finding 8: opened from the Express screen, Send a new receipt goes back to it. One press per file.
it("goes back to the Express screen underneath instead of stacking another", async () => {
  api.getOrder.mockResolvedValue(withRecord(releasedRejection("production")));
  await renderInSafeArea(<OrderDetailScreen />);
  fireEvent.press(await screen.findByRole("button", { name: "Send a new receipt" }));
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
});
