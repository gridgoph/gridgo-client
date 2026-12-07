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
}));

// C1: a screen drawn before the receipt went to Operations still offers
// Accept. GRIDGO refuses it; the re-read then shows the payment check, and
// the refusal does not stay on screen beside it (shot 123 kept it after the
// decision).
it("after a refusal the card shows the payment check, not a stale Not done", async () => {
  const decided = shopCancelledExpressOrder(OFFER_RECOVERY, {
    payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } },
  } as never);
  jest.mocked(api.getOrder).mockResolvedValueOnce(decided).mockResolvedValue(shopCancelledExpressOrder(OFFER_RECOVERY));
  jest.mocked(api.acceptShopRecovery).mockRejectedValue(
    new api.ApiError(409, { error: "refund_collection_reconciliation_required" }),
  );
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("button", { name: "Accept the new shop" }));
  expect(await screen.findByText("Payment being checked")).toBeTruthy();
  expect(screen.queryByText("Not done")).toBeNull();
});
