import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderDetailScreen from "@/app/order/[id]";
import type { Order } from "@/lib/api";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
import { resetServerClock } from "@/lib/serverClock";
import { useOrderSections } from "@/store/orderSections";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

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

// 7AF18935 review, amber 5: Order details opened from Express folded GRIDGO's fee
// into Printing while Operations' client fee switch was off. Render-only tests.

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
  useOrderSections.setState({ open: { artwork: false, payment: true, approval: false, history: false, specifications: false } });
  resetServerClock(0, true);
  setServiceFeeSwitch(false);
  api.getSettings.mockResolvedValue({ issueWindowHours: 24, serviceFeeRateBps: 0, deliveryFeeBands: [], serviceFeeVisibleToClient: false });
});

it("Payment details split an Express order's Printing into the shop's printing and GRIDGO's fee", async () => {
  // 12 pages × ₱3 + GRIDGO's ₱7.50 = ₱43.50, pick up.
  api.getOrder.mockResolvedValue(withRecord({ ...acceptedOrder([QR_OPTION]), deliveryFeeMinor: 0 } as Order));
  await renderInSafeArea(<OrderDetailScreen />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
  expect(await screen.findByText("GRIDGO service fee")).toBeTruthy();
  expect(screen.getByText("₱36.00")).toBeTruthy();
  expect(screen.getByText("₱7.50")).toBeTruthy();
});

it("an Express order whose figures do not make up its Printing keeps the one Printing line and no fee", async () => {
  const order = acceptedOrder([QR_OPTION]);
  const express = order.expressOrder as NonNullable<Order["expressOrder"]>;
  api.getOrder.mockResolvedValue(
    withRecord({ ...order, deliveryFeeMinor: 0, expressOrder: { ...express, money: { ...express.money!, gridgoFeeMinor: 900 } } } as Order),
  );
  await renderInSafeArea(<OrderDetailScreen />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
  expect((await screen.findAllByText("₱43.50")).length).toBeGreaterThan(0);
  expect(screen.queryByText("GRIDGO service fee")).toBeNull();
});

it("after a paid file replacement, the combined snapshot splits Printing and the change is not added twice", async () => {
  // Checkout ₱43.50 (₱36 + ₱7.50), then a paid ₱36 replacement (₱30 + ₱6):
  // GRIDGO's snapshot is ₱66 printing + ₱13.50 fee = ₱79.50 (7AF18935 second review).
  const order = acceptedOrder([QR_OPTION]);
  const express = order.expressOrder as NonNullable<Order["expressOrder"]>;
  api.getOrder.mockResolvedValue(
    withRecord({
      ...order,
      deliveryFeeMinor: 0,
      supplementalTotalMinor: 3600,
      changeRequests: [
        { id: "change_1", orderId: order.id, lineItemId: null, status: "applied", version: 1, totalMinor: 3600, createdAt: "2026-12-06T01:05:00.000Z", reason: "New file" },
      ],
      expressOrder: { ...express, money: { ...express.money!, printingMinor: 6600, gridgoFeeMinor: 1350, totalMinor: 7950 } },
    } as Order),
  );
  await renderInSafeArea(<OrderDetailScreen />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
  expect(await screen.findByText("GRIDGO service fee")).toBeTruthy();
  expect(screen.getByText("₱66.00")).toBeTruthy();
  expect(screen.getByText("₱13.50")).toBeTruthy();
  expect(screen.queryByText("+₱36.00")).toBeNull();
  expect(screen.getByText("Change · paid by QR: ₱36.00, already in Printing and the fee above.")).toBeTruthy();
  expect(screen.getAllByText("₱79.50").length).toBeGreaterThan(0);
});
