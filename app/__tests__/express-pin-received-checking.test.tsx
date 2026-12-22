import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { pinOrder, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
  expressOnMyWay: jest.fn(),
  sendShopQuickMessage: jest.fn(async () => undefined),
}));

// Review of #555 (B1): a QR receipt GRIDGO is still checking is not paid, so Pay stays the current step.
it("keeps Pay current while GRIDGO is still checking the QR receipt", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder({ status: "accepted", payment: { method: "qr_ph", release: null, review: null, status: "pending_confirmation", options: null } }, { state: "payment_authorized", payments: { initial: { status: "pending_confirmation" } } } as never));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Order accepted")).toBeTruthy();
  expect(screen.getByText(SHOP_A.name)).toBeTruthy();
  expect(screen.queryByText("Printing now")).toBeNull();
  expect(screen.getByLabelText("Step 4 of 4: Pay")).toBeTruthy();
  expect(screen.queryByLabelText("All 4 steps done")).toBeNull();
});
