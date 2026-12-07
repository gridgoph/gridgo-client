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

// Second review of #568 (C1): the same refusal code also means the paid
// amount and its records disagree and Operations must reconcile them. A
// refusal received while the payment already read as confirmed is not
// cleared by a read that still says confirmed: it stays, with its support
// guidance, and the choices are not offered again as if nothing happened.
it("keeps a refusal received on a confirmed payment, and does not offer the choice again", async () => {
  const confirmed = shopCancelledExpressOrder(OFFER_RECOVERY, {
    payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } },
  } as never);
  jest.mocked(api.getOrder).mockResolvedValue(confirmed);
  jest.mocked(api.acceptShopRecovery).mockRejectedValue(
    new api.ApiError(409, { error: "refund_collection_reconciliation_required" }),
  );
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("button", { name: "Accept the new shop" }));
  expect(await screen.findByText("Not done")).toBeTruthy();
  expect(await screen.findByText("GRIDGO needs to check this refund before it can go through. Message GRIDGO support.")).toBeTruthy();
  expect(screen.queryByText(/still checking a payment|once it is confirmed/)).toBeNull();
  expect(api.getOrder).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Not done")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Accept the new shop" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByRole("button", { name: "Get a full refund instead" }).props.accessibilityState).toMatchObject({ disabled: true });
});
