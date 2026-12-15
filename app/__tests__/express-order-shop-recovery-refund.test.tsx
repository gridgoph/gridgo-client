import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { REFUND_CHOSEN, REFUND_SENT, shopCancelledExpressOrder } from "@/test/expressShopRecovery";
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

// Review of #562 (P1 1 and 2): once the order names the refund the client chose, Express stays out
// of the tracker whatever the separate refund list does, and keeps the refund once it is sent.
const never = () => new Promise<api.Refund[]>(() => undefined);

it("keeps a chosen refund off the tracker while the refund list is still loading", async () => {
  jest.mocked(api.listOrderRefunds).mockImplementation(never);
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(REFUND_CHOSEN));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("View refund")).toBeTruthy();
  expect(screen.queryByText("Printing now")).toBeNull();
  expect(screen.queryByText(/is printing/)).toBeNull();
});

it("keeps a chosen refund off the tracker when the refund list fails", async () => {
  jest.mocked(api.listOrderRefunds).mockRejectedValue(new Error("offline"));
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(REFUND_CHOSEN, { state: "production" }, { status: "printing" }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("View refund")).toBeTruthy();
  expect(screen.queryByText("Printing now")).toBeNull();
  expect(screen.queryByText(/printing your files/)).toBeNull();
});

it("keeps the sent refund on a cancelled Express order and never offers another shop", async () => {
  jest.mocked(api.listOrderRefunds).mockResolvedValue([refund({ id: "refund_shop", orderId: "order_1", status: "paid" })]);
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(REFUND_SENT, { state: "cancelled" }, { status: "cancelled" }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("View refund")).toBeTruthy();
  expect(screen.queryByText("Choose another shop")).toBeNull();
});

it("keeps the sent refund reachable when the refund list fails", async () => {
  jest.mocked(api.listOrderRefunds).mockRejectedValue(new Error("offline"));
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(REFUND_SENT, { state: "cancelled" }, { status: "cancelled" }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("View refund")).toBeTruthy();
  expect(screen.queryByText("Choose another shop")).toBeNull();
});

it("shows the held refund before any recovery or replacement choice, even while checking an earlier receipt", async () => {
  jest.mocked(api.listOrderRefunds).mockResolvedValue([]);
  jest.mocked(api.getOrder).mockResolvedValue(shopCancelledExpressOrder(null, {
    refundHold: true, heldPayment: { status: "refund_pending", releaseDueAt: null, releasedBy: null, releasedAt: null },
  }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Refund pending")).toBeTruthy();
  expect(screen.queryByText("Choose another shop")).toBeNull();
  expect(screen.queryByText("Add receiving QR")).toBeNull();
});
