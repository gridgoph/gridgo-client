import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { pinOrder, seedRequest } from "@/test/acceptFirstFixtures";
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

// Ten wrong tries lock the PIN: GRIDGO hides it until Operations resets it.
it("says the PIN is being reset instead of showing an old one", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(
    pinOrder(
      { status: "ready", onMyWay: { at: new Date().toISOString(), walkMinutes: 6 }, pickupPinIssued: true, pickupPin: null },
      { state: "ready_for_dispatch" },
    ),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Your PIN is being reset")).toBeTruthy();
  expect(screen.queryByText("YOUR PICKUP PIN")).toBeNull();
});

// An order placed before this build keeps the counter code screen it was made with.
it("leaves a counter-code order on the screen it had", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(
    pinOrder({ status: "ready", pickupHandover: "counter_code", pickupCode: "012345" }, { state: "ready_for_dispatch", tracker: undefined }),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("012 345")).toBeTruthy();
  expect(screen.queryByText("Your print is ready!")).toBeNull();
});
