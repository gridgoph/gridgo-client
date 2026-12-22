import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderReceiptScreen from "@/app/order/receipt";
import { SERVICE_FEE_EXPLAINER } from "@/lib/serviceFee";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { orderId?: string; from?: string };

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: mockBack,
    canGoBack: () => true,
    dismissTo: jest.fn(),
  }),
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({ addListener: () => () => undefined }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
  Stack: {
    Screen: () => null,
  },
}));

jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: jest.fn(),
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getInvoice: jest.fn(),
    getOrder: jest.fn(),
    getSettings: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const frame = { x: 0, y: 0, width: 390, height: 844 };
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const wrap = (node: ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame, insets }}>{node}</SafeAreaProvider>
);

describe("order receipt", () => {
  beforeEach(() => {
    // Operations shows the fee; the switch-off case is receipt-fee-switch.test.tsx.
    setServiceFeeSwitch(true);
    mockPush.mockReset();
    mockBack.mockReset();
    mockParams = { orderId: "ord_3ff0128e105a" };
    api.getSettings.mockResolvedValue({
      issueWindowHours: 24,
      serviceFeeRateBps: 1000,
      deliveryFeeBands: [],
    });
    api.getInvoice.mockResolvedValue({
      invoiceNumber: "GG-20260824-0001",
      orderId: "ord_3ff0128e105a",
      issuedAt: "2026-08-24T01:00:00.000Z",
      currency: "PHP",
      lines: [
        {
          id: "line_1",
          jobId: "job_1",
          itemName: "Flyers",
          quantity: 100,
          unitPriceMinor: 4000,
          amountMinor: 4000,
          artworkFileId: null,
          mockupFileId: null,
          dropoff: null,
        },
      ],
      itemSubtotalMinor: 4000,
      serviceFeeRateBps: 1000,
      serviceFeeMinor: 400,
      deliveryLines: [],
      deliveryFeeMinor: 2500,
      totalMinor: 6900,
      paymentPlan: { method: "qr_manual", downpaymentMinor: 5175, balanceMinor: 1725 },
    });
    api.getOrder.mockResolvedValue({
      id: "ord_3ff0128e105a",
      state: "needs_qa",
      rated: false,
      payments: {
        initial: {
          amountMinor: 5175,
          method: "qr_manual",
          status: "pending_confirmation",
          reference: "1234567890123",
          submittedAt: "2026-08-24T01:00:00.000Z",
          confirmedAt: null,
        },
      },
    });
  });

  it("goes back to the existing order instead of stacking a second detail page", async () => {
    mockParams.from = "order";
    await render(wrap(<OrderReceiptScreen />));
    await screen.findByText("Order receipt");
    await fireEvent.press(screen.getByRole("button", { name: "Back to order" }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("offers a way out when an incomplete link cannot request an invoice", async () => {
    mockParams = {};
    await render(wrap(<OrderReceiptScreen />));
    expect(screen.getByRole("button", { name: "Go to Orders" })).toBeTruthy();
    expect(screen.queryByText("Order receipt")).toBeNull();
  });

  it("offers navigation to the order for a direct receipt link", async () => {
    await render(wrap(<OrderReceiptScreen />));
    await fireEvent.press(await screen.findByRole("button", { name: "View this order" }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: mockParams.orderId } });
  });

  it("shows GRIDGO printing, delivery and total without adding the fee twice", async () => {
    await render(wrap(<OrderReceiptScreen />));

    expect(await screen.findByText("Order receipt")).toBeTruthy();
    expect(screen.getByText("GG-20260824-0001")).toBeTruthy();
    expect(screen.getByText("Printing")).toBeTruthy();
    expect(screen.getAllByText("₱44.00").length).toBeGreaterThan(0);
    expect(screen.queryByText("₱40.00")).toBeNull();
    expect(screen.getByText("Delivery")).toBeTruthy();
    expect(screen.getByText("₱25.00")).toBeTruthy();
    expect(screen.getByText("Service fee · 10%")).toBeTruthy();
    expect(screen.queryByText("₱4.00")).toBeNull();
    expect(screen.getByText("₱69.00")).toBeTruthy();
    expect(screen.getByText("1234567890123")).toBeTruthy();
    // Paused for the pilot (gridgoph/gridgo-web#61).
    expect(screen.queryByText("Request a physical invoice")).toBeNull();

    expect(screen.queryByText("View more")).toBeNull();
    expect(screen.getByText("Included")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Service fee · 10%, Included"));
    expect(screen.getByText(SERVICE_FEE_EXPLAINER)).toBeTruthy();
  });

  it("keeps the Flyers pack at ₱440 on the acknowledgement receipt", async () => {
    api.getInvoice.mockResolvedValue({
      invoiceNumber: "GG-FLYERS", orderId: "ord_3ff0128e105a",
      issuedAt: "2026-09-24T01:00:00.000Z", currency: "PHP",
      lines: [{
        id: "line_price", jobId: "job_price", itemName: "Flyers", quantity: 1,
        unitPriceMinor: 40000, amountMinor: 40000,
        artworkFileId: null, mockupFileId: null, dropoff: null,
      }],
      itemSubtotalMinor: 40000, serviceFeeRateBps: 1000, serviceFeeMinor: 4000,
      deliveryLines: [], deliveryFeeMinor: 0, totalMinor: 44000,
      paymentPlan: { method: "qr_manual", downpaymentMinor: 33000, balanceMinor: 11000 },
    });
    await render(wrap(<OrderReceiptScreen />));
    await screen.findByText("Order receipt");
    // Receipt line, Printing and Total each carry the fee exactly once.
    expect(screen.getAllByText("₱440.00")).toHaveLength(3);
    expect(screen.queryByText("₱484.00")).toBeNull();
    expect(screen.queryByText("₱400.00")).toBeNull();
  });

  it("names no rate when the order was priced by GRIDGO's fee table", async () => {
    // gridgo-api prices a new order by brackets (45% of the first ₱2,000) and
    // snapshots `serviceFeeRateBps: null`; the live 10% is a legacy setting.
    api.getInvoice.mockResolvedValue({
      invoiceNumber: "GG-BRACKETS", orderId: "ord_3ff0128e105a",
      issuedAt: "2026-12-06T04:47:00.000Z", currency: "PHP",
      lines: [{
        id: "line_b", jobId: "job_b", itemName: "Booklets", quantity: 20,
        unitPriceMinor: 250, amountMinor: 5000, clientAmountMinor: 7250,
        artworkFileId: null, mockupFileId: null, dropoff: null,
      }],
      itemSubtotalMinor: 5000, clientItemSubtotalMinor: 7250,
      serviceFeeRateBps: null, serviceFeeMinor: 2250,
      deliveryLines: [], deliveryFeeMinor: 8900, totalMinor: 16150,
      paymentPlan: { method: "qr_manual", downpaymentMinor: 16150, balanceMinor: 0 },
    });
    await render(wrap(<OrderReceiptScreen />));
    await screen.findByText("Order receipt");
    expect(screen.getByText("Service fee")).toBeTruthy();
    expect(screen.queryByText(/Service fee ·/)).toBeNull();
    expect(screen.getByText("₱161.50")).toBeTruthy();
  });

  it("links to a printed-invoice request filed before the pilot pause", async () => {
    const order = await api.getOrder("ord_3ff0128e105a");
    api.getOrder.mockResolvedValue({
      ...order,
      physicalInvoiceRequest: {
        orderId: "ord_3ff0128e105a",
        contactPerson: "Ana Reyes",
        officeAddress: "12 J.P. Laurel Ave",
        operatingHours: "Mon–Fri 9am–5pm",
        requestedAt: "2026-09-20T02:00:00.000Z",
      },
    });
    await render(wrap(<OrderReceiptScreen />));
    expect(await screen.findByText("View physical invoice request")).toBeTruthy();
    expect(screen.queryByText("Request a physical invoice")).toBeNull();
  });

  it("offers a printed-invoice request when Super Admin has turned it on", async () => {
    api.getSettings.mockResolvedValue({
      issueWindowHours: 24,
      serviceFeeRateBps: 1000,
      deliveryFeeBands: [],
      physicalInvoiceRequestsEnabled: true,
    });
    await render(wrap(<OrderReceiptScreen />));
    expect(await screen.findByText("Request a physical invoice")).toBeTruthy();
    expect(screen.queryByText("View physical invoice request")).toBeNull();
  });
});
