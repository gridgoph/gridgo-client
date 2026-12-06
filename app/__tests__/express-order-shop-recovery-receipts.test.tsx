import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { NO_MATCH_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";
import { renderScreen } from "@/test/renderScreen";
import { awaitingPaymentRecovery, topUpChange } from "@/test/shopChangeFixtures";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getSettings: jest.fn(async () => ({ paymentQr: null })),
  listOrderRefunds: jest.fn(async () => []),
}));

// Review of #562 (P1 3, P2): every receipt the order says is being checked keeps "you have not paid"
// off the Express recovery card; a rejected receipt with nothing new keeps it. Render-only.
const NOT_PAID = /not paid for this yet|nothing is charged/;
const unsent = { initial: { label: "Full payment", status: "not_submitted", amountMinor: 4350, method: "qr_manual", rejectionReason: "The amount does not match", confirmedAt: null } };

it("says nothing about payment while a late receipt waits on Operations", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(
    shopCancelledExpressOrder(NO_MATCH_RECOVERY, { payments: unsent } as never, {
      payment: { method: "qr_ph", release: null, review: null, status: "not_submitted", options: null, lateReceipt: { at: "2026-12-06T16:49:25.714Z", reason: "sent_after_shop_cancel", status: "ops_review" } },
    } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Get a full refund")).toBeTruthy();
  expect(screen.queryByText(NOT_PAID)).toBeNull();
});

it("still says nothing was charged after a rejected receipt with nothing new sent", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(
    shopCancelledExpressOrder(NO_MATCH_RECOVERY, { payments: unsent } as never, {
      payment: { method: "qr_ph", release: null, review: null, status: "not_submitted", options: null },
    } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(NOT_PAID)).toBeTruthy();
});

it("says nothing about payment while the new shop's top-up receipt is checked", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(
    shopCancelledExpressOrder(awaitingPaymentRecovery(), {
      payments: {},
      changeRequests: [topUpChange({ status: "pending_confirmation", payment: { proofFileId: "file_1", reference: "GCASH-9", submittedAt: "2026-12-06T17:00:00.000Z" } })],
    } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("GCASH-9")).toBeTruthy();
  expect(screen.queryByText(NOT_PAID)).toBeNull();
});

it("pays the rest with the settings the screen already read, and no second settings read", async () => {
  jest.mocked(api.getSettings).mockClear();
  jest.mocked(api.getOrder).mockResolvedValue(
    shopCancelledExpressOrder(awaitingPaymentRecovery(), { payments: {}, changeRequests: [topUpChange()] } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Pay ₱150.00 to move to the new shop")).toBeTruthy();
  expect(await screen.findByText("Show payment QR")).toBeTruthy();
  expect(api.getSettings).toHaveBeenCalledTimes(1);
});
