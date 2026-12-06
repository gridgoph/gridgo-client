import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { pinOrder, pinTracker, seedRequest } from "@/test/acceptFirstFixtures";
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

const readyTracker = pinTracker({
  status: "ready",
  pickup: { handover: "on_my_way_pin", onMyWayAvailable: true, onMyWayAt: null, walkMinutes: null },
  quickMessages: [
    { code: "staple", text: "Can you staple it?" },
    { code: "there_in_10", text: "I'll be there in 10 mins" },
    { code: "keep_until", text: "Please keep it until {time}", needsTime: true },
  ],
});
// prodqa 1206: a paid pick-up has nothing left to pay, so the step line is done, not on Pay.
it("shows every step done on a pick-up that is already paid", async () => {
  seedRequest();
  const ready = pinOrder(
    { status: "ready", payment: { method: "qr_manual", release: null, review: null, status: "confirmed", options: null } },
    { state: "ready_for_dispatch", tracker: readyTracker },
  );
  jest.mocked(api.getOrder).mockResolvedValue(ready);
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Your print is ready!")).toBeTruthy();
  expect(screen.getByText("Paid")).toBeTruthy();
  expect(screen.getByLabelText("All 4 steps done")).toBeTruthy();
  expect(screen.queryByLabelText("Step 4 of 4: Pay")).toBeNull();
});
