import { fireEvent, screen } from "@testing-library/react-native";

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

// 83C6494A, 2.4: after paying, one clear status — and the PIN is not shown yet.
it("says the order is in, sums it up and promises the PIN only after I'm on my way", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(pinOrder());
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Printing now")).toBeTruthy();
  // Cash is still owed at the counter, so Pay is the current step (review of #555, B1).
  expect(screen.getByLabelText("Step 4 of 4: Pay")).toBeTruthy();
  expect(screen.getByText("12 pages · A4 · B&W")).toBeTruthy();
  expect(screen.getByText("~10 min")).toBeTruthy();
  expect(screen.getByText("Cash at pickup")).toBeTruthy();
  expect(screen.getByText(SHOP_A.name)).toBeTruthy();
  expect(screen.getByText(/tap “I'm on my way” to see your PIN/)).toBeTruthy();
  expect(screen.queryByText(/^\d{3}$/)).toBeNull();
  expect(screen.getByRole("button", { name: "Back to home" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("link", { name: "Order details" }));
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: "/order/[id]", params: { id: "order_1", full: "1", from: "express" },
  });
  await fireEvent.press(screen.getByRole("button", { name: "Track order" }));
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/tracker", params: { id: "order_1" } });
});
