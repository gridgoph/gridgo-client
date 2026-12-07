import { screen } from "@testing-library/react-native";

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
}));

// gg-e2e-dev-run-e C1 (shots 116–118, 186): the shop cancelled while
// Operations still had the QR receipt. Both choices used to be live and each
// tap answered "Not done". No presses in this file.

it("says GRIDGO is checking the payment and holds both choices until it has", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(OFFER_RECOVERY));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("GRIDGO is checking your payment first. You can choose once it has.")).toBeTruthy();
  expect(screen.getByText("Payment being checked")).toBeTruthy();
  // The intro states the facts and invites no choice before the hold is explained.
  expect(screen.getByText("GRIDGO found another vetted shop that prints the same item, to the same specs, at the same price.")).toBeTruthy();
  expect(screen.queryByText(/Choose it, or a full refund/)).toBeNull();
  expect(screen.getByRole("button", { name: "Accept the new shop" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByRole("button", { name: "Get a full refund instead" }).props.accessibilityState).toMatchObject({ disabled: true });
  // C7: the new Express shop's window is not known yet: no duration, never "within an hour".
  expect(screen.getByText(/The new shop is asked to accept, then printing starts\./)).toBeTruthy();
  expect(screen.queryByText(/within an hour|minute/)).toBeNull();
  // Nothing new is read for it.
  expect(api.getOrder).toHaveBeenCalledTimes(1);
});

it("offers both choices once Operations has confirmed the payment", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(
    shopCancelledExpressOrder(OFFER_RECOVERY, {
      payments: { initial: { status: "confirmed", amountMinor: 4350, method: "qr_manual" } },
    } as never),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Accept the new shop")).toBeTruthy();
  expect(screen.queryByText("Payment being checked")).toBeNull();
  expect(screen.getByRole("button", { name: "Accept the new shop" }).props.accessibilityState?.disabled).toBeFalsy();
  expect(screen.getByRole("button", { name: "Get a full refund instead" }).props.accessibilityState?.disabled).toBeFalsy();
});
