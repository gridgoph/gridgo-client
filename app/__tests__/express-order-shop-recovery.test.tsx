import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { SHOP_RECOVERY_HEADLINE } from "@/lib/shopRecovery";
import { NO_MATCH_RECOVERY, OFFER_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";
import { refund } from "@/test/refundFixtures";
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

// Finding N1: the shop cancelled while the QR receipt waited on GRIDGO, and the
// Express screen kept saying the shop was printing. No presses in this file.

it("shows the shop could not take it and the refund, not the printing tracker", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(NO_MATCH_RECOVERY));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(SHOP_RECOVERY_HEADLINE)).toBeTruthy();
  expect(screen.getByText("Get a full refund")).toBeTruthy();
  // The receipt the client sent is still with Operations: never "you have not paid".
  expect(screen.queryByText(/not paid|nothing is charged/)).toBeNull();
  expect(screen.queryByText(/is printing/)).toBeNull();
  expect(screen.queryByText("Printing now")).toBeNull();
  expect(screen.queryByText("View order")).toBeNull();
  // Order details is still one tap away.
  expect(screen.getByRole("link", { name: "Order details" })).toBeTruthy();
  // The order read the screen already makes is the only one: nothing is read again for the card.
  expect(api.getOrder).toHaveBeenCalledTimes(1);
});

it("offers the replacement shop and the refund, as the order page does", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(OFFER_RECOVERY));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Accept the new shop")).toBeTruthy();
  expect(screen.getByText("Get a full refund instead")).toBeTruthy();
  expect(screen.queryByText(/is printing/)).toBeNull();
});

it("a released receipt does not claim production started until the shop reports printing", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(null));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Cleared to print")).toBeTruthy();
  expect(screen.queryByText("Printing now")).toBeNull();
  expect(screen.queryByText(SHOP_RECOVERY_HEADLINE)).toBeNull();
});

it("shows printing once the shop has started", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(null, {}, { status: "printing" }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Printing now")).toBeTruthy();
  expect(screen.queryByText(SHOP_RECOVERY_HEADLINE)).toBeNull();
});

it("once the refund is chosen, back on Express shows that refund, not the shop printing", async () => {
  const chosen = refund({ id: "refund_shop", orderId: "order_1" });
  jest.mocked(api.listOrderRefunds).mockResolvedValue([chosen]);
  jest.mocked(api.getOrder).mockResolvedValue({
    ...shopCancelledExpressOrder({ ...NO_MATCH_RECOVERY, status: "refund_requested", refundRequestId: "refund_shop", canRefund: false }),
    refundHold: true,
  } as api.Order);
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("View refund")).toBeTruthy();
  expect(screen.queryByText(/is printing/)).toBeNull();
  expect(screen.queryByText("Printing now")).toBeNull();
});
