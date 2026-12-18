import { fireEvent, screen, waitFor } from "@testing-library/react-native";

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

// GRIDGO opened its recovery (nextStep client_closes_order): the one action is closing the order,
// through the recovery's refund call with that recovery's id, asked once and sent once.
it("closes the order through the recovery's refund call", async () => {
  seedRequest();
  const blocked = blockedOrder({ pin: true, nextStep: "client_closes_order", overrides: {
    shopRecovery: {
      id: "recovery_1", status: "awaiting_client", fault: "gridgo", createdAt: new Date().toISOString(),
      refundRequestId: null, replacement: null, canAccept: false, canRefund: true,
    },
  } });
  jest.mocked(api.getOrder).mockResolvedValue(blocked);
  jest.mocked(api.refundShopRecovery).mockImplementation(async () => {
    jest.mocked(api.getOrder).mockResolvedValue({ ...blocked, state: "cancelled", expressOrder: { ...blocked.expressOrder!, status: "cancelled", voucherCashBlocked: undefined } });
    return null;
  });
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(/Close the order to get your voucher back/)).toBeTruthy();
  expectNothingToAct();
  // The recovery card's own choices would offer a refund of money never paid.
  expect(screen.queryByText("Get a full refund")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Close order" }));
  expect(await screen.findByText("Close this order?")).toBeTruthy();
  const confirm = screen.getAllByRole("button", { name: "Close order" }).at(-1)!;
  await fireEvent.press(confirm);
  await waitFor(() => expect(api.refundShopRecovery).toHaveBeenCalledTimes(1));
  expect(jest.mocked(api.refundShopRecovery).mock.calls[0].slice(0, 2)).toEqual(["order_1", "recovery_1"]);
  expect(typeof jest.mocked(api.refundShopRecovery).mock.calls[0][2]).toBe("string");
  await waitFor(() => expect(screen.queryByText(/Close the order to get your voucher back/)).toBeNull());
});
