import { fireEvent, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { OFFER_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";
import { renderScreen } from "@/test/renderScreen";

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
  getSettings: jest.fn(async () => ({})),
  listOrderRefunds: jest.fn(async () => []),
  acceptShopRecovery: jest.fn(),
  refundShopRecovery: jest.fn(),
  newIdempotencyKey: jest.fn(() => "key_1"),
}));

// Third review of #568 (C1): a refund refused while the payment already reads
// confirmed is a reconciliation, not a payment check. It must not tell a client
// whose payment is confirmed to wait for confirmation. Pressing twice (open the
// dialog, confirm) spends the file, so this test is alone here.
it("a refund refused on a confirmed payment says GRIDGO must check it, not wait for confirmation", async () => {
  const confirmed = shopCancelledExpressOrder(OFFER_RECOVERY, {
    payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } },
  } as never);
  jest.mocked(api.getOrder).mockResolvedValue(confirmed);
  jest.mocked(api.refundShopRecovery).mockRejectedValue(
    new api.ApiError(409, { error: "refund_collection_reconciliation_required" }),
  );
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("button", { name: "Get a full refund instead" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Get a full refund" }));
  expect(await screen.findByText("GRIDGO needs to check this refund before it can go through. Message GRIDGO support.")).toBeTruthy();
  expect(api.refundShopRecovery).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/still checking a payment|once it is confirmed/)).toBeNull();
});
