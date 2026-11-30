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

const onTheWay = (pin: string | null) =>
  pinOrder(
    { status: "ready", onMyWay: { at: new Date().toISOString(), walkMinutes: 6 }, pickupPinIssued: true, pickupPin: pin },
    {
      state: "ready_for_dispatch",
      tracker: pinTracker({
        status: "ready",
        pickup: { handover: "on_my_way_pin", onMyWayAvailable: true, onMyWayAt: new Date().toISOString(), walkMinutes: 6 },
        quickMessages: [
          { code: "im_here", text: "I'm here · Ania na ko" },
          { code: "running_late", text: "Running late" },
          { code: "thank_you", text: "Thank you!" },
        ],
      }),
    },
  );

// 83C6494A, 2.6: the PIN shows only now, and the shop knows.
it("shows the six-digit PIN, the shop knowing, the cash and the on-the-way messages", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(onTheWay("048291"));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(`${SHOP_A.name} knows you're coming · ~6 min walk`)).toBeTruthy();
  expect(screen.getByLabelText("Your pickup PIN: 0 4 8 2 9 1")).toBeTruthy();
  expect(screen.getByText("Say or show this at the counter. The shop hands over only with this PIN.")).toBeTruthy();
  expect(screen.getByText("₱43.50 cash")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send: I'm here · Ania na ko" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send: Running late" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send: Thank you!" })).toBeTruthy();
  expect(screen.queryByText("QUICK MESSAGES")).toBeNull();
  // Nothing on this screen hands the order over: only the shop can, with the PIN.
  expect(screen.queryByText(/I'm on my way/)).toBeNull();
});

it("sends a quick message through the shop chat", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(onTheWay("048291"));
  await renderScreen(<ExpressOrderRoute />);
  fireEvent.press(await screen.findByRole("button", { name: "Send: I'm here · Ania na ko" }));
  expect(await screen.findByText("Sent: I'm here · Ania na ko")).toBeTruthy();
  expect(api.sendShopQuickMessage).toHaveBeenCalledWith("order_1", { code: "im_here" });
});
