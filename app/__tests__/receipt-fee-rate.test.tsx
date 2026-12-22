import { cleanup, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderReceiptScreen from "@/app/order/receipt";
import { ApiError } from "@/lib/api";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }),
  useLocalSearchParams: () => ({ orderId: "ord_fee" }),
  useNavigation: () => ({ addListener: () => () => undefined }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
  Stack: { Screen: () => null },
}));

jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getInvoice: jest.fn(), getOrder: jest.fn(), getSettings: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const wrap = (node: ReactElement) => (
  <SafeAreaProvider
    initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
  >
    {node}
  </SafeAreaProvider>
);

// The dev run's basket (6 Dec): ₱50 shop printing, 45% bracket fee ₱22.50,
// ₱89 delivery, ₱161.50 total. GRIDGO snapshots no rate for a bracket order.
const bracketOrder = {
  id: "ord_fee",
  title: "Booklets",
  quantity: 20,
  state: "needs_qa",
  rated: false,
  createdAt: "2026-12-06T04:47:00.000Z",
  totalMinor: 16150,
  deliveryFeeMinor: 8900,
  serviceFeeMinor: 2250,
  serviceFeeRateBps: null,
  payments: {},
};

beforeEach(() => {
  setServiceFeeSwitch(true);
  // The legacy live rate a bracket order was never priced at.
  api.getSettings.mockResolvedValue({ issueWindowHours: 24, serviceFeeRateBps: 1000, deliveryFeeBands: [] });
});

afterEach(async () => {
  await cleanup();
});

it("keeps an unknown rate unknown when the invoice cannot be read: no 0%", async () => {
  api.getInvoice.mockRejectedValue(new ApiError(404, { error: "not_found" }));
  api.getOrder.mockResolvedValue(bracketOrder);
  await render(wrap(<OrderReceiptScreen />));
  expect(await screen.findByText("Service fee")).toBeTruthy();
  expect(screen.queryByText(/Service fee ·/)).toBeNull();
  expect(screen.getAllByText("₱72.50").length).toBeGreaterThan(0);
  expect(screen.getByText("₱161.50")).toBeTruthy();
});

it("names no rate on a voucher order read from the order alone", async () => {
  api.getInvoice.mockRejectedValue(new Error("timeout"));
  api.getOrder.mockResolvedValue({ ...bracketOrder, totalMinor: 15950, voucherDiscountMinor: 200 });
  await render(wrap(<OrderReceiptScreen />));
  expect(await screen.findByText("Service fee")).toBeTruthy();
  expect(screen.queryByText(/Service fee ·/)).toBeNull();
  expect(screen.getByText("Voucher")).toBeTruthy();
  expect(screen.getByText("₱159.50")).toBeTruthy();
});

it("omits a zero fee even if the order retains a rate", async () => {
  api.getInvoice.mockRejectedValue(new Error("timeout"));
  api.getOrder.mockResolvedValue({ ...bracketOrder, serviceFeeMinor: 0, serviceFeeRateBps: 1000 });
  await render(wrap(<OrderReceiptScreen />));
  expect(await screen.findByText("₱161.50")).toBeTruthy();
  expect(screen.queryByText(/Service fee/)).toBeNull();
  expect(screen.queryByText("View more")).toBeNull();
});
