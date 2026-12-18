import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { blockedOrder, WAIT_MESSAGE } from "@/test/voucherCashBlockedFixtures";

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
  refundShopRecovery: jest.fn(),
  sendShopQuickMessage: jest.fn(async () => undefined),
}));

/** Nothing on screen invites the client to pay cash, walk over, or use a PIN or code. */
function expectNothingToAct() {
  expect(screen.queryByText("I'm on my way")).toBeNull();
  expect(screen.queryByText("Padulong na ko")).toBeNull();
  expect(screen.queryByText("Pay at the counter")).toBeNull();
  expect(screen.queryByText(/[0-9] cash$/)).toBeNull();
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.queryByText("YOUR PICKUP PIN")).toBeNull();
  expect(screen.queryByText("Your PIN is being reset")).toBeNull();
  expect(screen.queryByText(/wrong PINs/)).toBeNull();
  expect(screen.queryByText(/012 ?345/)).toBeNull();
  expect(screen.queryByText(/482/)).toBeNull();
  expect(screen.queryByText("QUICK MESSAGES")).toBeNull();
}

// Astra, 18 Dec: a ready voucher order that chose cash before cash closed for it. The API refuses
// pickup and on-my-way; the screen asked for PHP 23.50 cash and offered I'm on my way.
it("shows GRIDGO's message and asks for nothing on a ready order with no PIN yet", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(blockedOrder({ pin: false }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(WAIT_MESSAGE)).toBeTruthy();
  expect(screen.getByText("This order cannot be paid in cash")).toBeTruthy();
  expectNothingToAct();
  expect(screen.queryByRole("button", { name: "Close order" })).toBeNull();
  expect(api.expressOnMyWay).not.toHaveBeenCalled();
});
