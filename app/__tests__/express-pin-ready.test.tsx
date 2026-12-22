import { fireEvent, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { pinOrder, pinTracker, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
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

// 83C6494A, 2.5: ready, with the cash still to pay and one big I'm on my way.
it("tells the shop the client is coming when they tap I'm on my way", async () => {
  seedRequest();
  const ready = pinOrder({ status: "ready" }, { state: "ready_for_dispatch", tracker: readyTracker });
  jest.mocked(api.getOrder).mockResolvedValue(ready);
  const coming = {
    ...ready,
    expressOrder: { ...ready.expressOrder!, onMyWay: { at: new Date().toISOString(), walkMinutes: 6 }, pickupPinIssued: true, pickupPin: "482917" },
  };
  // GRIDGO answers the tap and every read after it with the PIN, so the re-read the screen makes cannot undo it.
  jest.mocked(api.expressOnMyWay).mockImplementation(async () => {
    jest.mocked(api.getOrder).mockResolvedValue(coming);
    return { orderId: "order_1", state: "ready_for_dispatch", expressOrder: coming.expressOrder };
  });
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Your print is ready!")).toBeTruthy();
  expect(screen.getByText(`${SHOP_A.name} · 12 pages · A4 · B&W`)).toBeTruthy();
  expect(screen.getByText("Pay at the counter")).toBeTruthy();
  expect(screen.getByText("₱43.50 cash")).toBeTruthy();
  expect(screen.getByText("Padulong na ko")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message the shop" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Call" })).toBeNull();
  expect(screen.getByText("QUICK MESSAGES")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send: I'll be there in 10 mins" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Send: Please keep it until \d{1,2} (AM|PM)$/ })).toBeTruthy();
  // The chat's own quick replies are not this screen's.
  expect(screen.queryByText("Can you staple it?")).toBeNull();
  // No PIN before the tap.
  expect(screen.queryByText("YOUR PICKUP PIN")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "I'm on my way. Padulong na ko" }));
  expect(await screen.findByText("YOUR PICKUP PIN")).toBeTruthy();
  expect(api.expressOnMyWay).toHaveBeenCalledWith("order_1");
});
