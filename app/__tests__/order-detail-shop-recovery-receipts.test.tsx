import { screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import { NO_MATCH_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";
import { refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";
import { awaitingPaymentRecovery, topUpChange } from "@/test/shopChangeFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "ord_refund_1", full: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock("@/lib/api", () => require("@/test/orderScreenMocks").orderScreenApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  api.listOrderRefunds.mockResolvedValue([]);
});

// Review of #562 (P1 3): the shared card on the full order page reads the same receipts. Render-only.
const NOT_PAID = /not paid for this yet|nothing is charged/;

it("says nothing about payment while an Express late receipt waits on Operations", async () => {
  api.getOrder.mockResolvedValue(
    shopCancelledExpressOrder(
      NO_MATCH_RECOVERY,
      { id: "ord_refund_1", payments: { initial: { label: "Full payment", status: "not_submitted", amountMinor: 4350, method: "qr_manual", confirmedAt: null } } } as never,
      { payment: { method: "qr_ph", release: null, review: null, status: "not_submitted", options: null, lateReceipt: { at: "2026-12-06T16:49:25.714Z", reason: "sent_after_shop_cancel", status: "ops_review" } } } as never,
    ),
  );
  await renderScreen(<OrderDetailScreen />);
  expect(await screen.findByText("Get a full refund")).toBeTruthy();
  expect(screen.queryByText(NOT_PAID)).toBeNull();
});

it("says nothing about payment while the new shop's top-up receipt is checked", async () => {
  api.getOrder.mockResolvedValue(
    refundOrder({
      state: "supplier_assigned",
      payments: {},
      shopRecovery: awaitingPaymentRecovery(),
      changeRequests: [topUpChange({ status: "pending_confirmation", payment: { proofFileId: "file_1", reference: "GCASH-9", submittedAt: "2026-10-05T11:00:00+08:00" } })],
    }),
  );
  await renderScreen(<OrderDetailScreen />);
  expect(await screen.findByText("GCASH-9")).toBeTruthy();
  expect(screen.queryByText(NOT_PAID)).toBeNull();
});

it("keeps the not-paid note on an unpaid order with no receipt", async () => {
  api.getOrder.mockResolvedValue(refundOrder({ state: "supplier_assigned", payments: {}, shopRecovery: { ...NO_MATCH_RECOVERY } }));
  await renderScreen(<OrderDetailScreen />);
  expect(await screen.findByText(NOT_PAID)).toBeTruthy();
});
