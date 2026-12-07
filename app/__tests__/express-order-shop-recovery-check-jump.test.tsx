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

// Review of #568 (C1): an older read carries no initial payment status, so
// the choices are live. A tap while Operations still checks the receipt is
// refused; before the refresh returns, Operations confirms. The refresh lands
// straight on `confirmed`: the refusal must go, and the choices stay offered.
it("clears the payment-check refusal when the next read shows the decision", async () => {
  const older = shopCancelledExpressOrder(OFFER_RECOVERY, { payments: {} } as never);
  const confirmed = shopCancelledExpressOrder(OFFER_RECOVERY, {
    payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } },
  } as never);
  jest.mocked(api.getOrder).mockResolvedValueOnce(older).mockResolvedValue(confirmed);
  jest.mocked(api.acceptShopRecovery).mockRejectedValue(
    new api.ApiError(409, { error: "refund_collection_reconciliation_required" }),
  );
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("button", { name: "Accept the new shop" }));
  await screen.findByText(/choose once it has|Choose it, or a full refund/);
  expect(await screen.findByText("Choose it, or a full refund.", { exact: false })).toBeTruthy();
  expect(api.getOrder).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("Not done")).toBeNull();
  expect(screen.getByRole("button", { name: "Accept the new shop" }).props.accessibilityState?.disabled).toBeFalsy();
});
