import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { acceptedA3Order } from "@/test/expressOrderA3";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_a3" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
}));

// An order without links, or from a GRIDGO that sends none, draws no section.
it("draws no design links section on an order without any", async () => {
  const base = acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open");
  jest.mocked(api.getOrder).mockResolvedValue({ ...base, fulfillmentMode: "pickup", rated: true } as api.Order);
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Order details")).toBeTruthy();
  expect(screen.queryByText("Design links")).toBeNull();
});

it("keeps group progress and the full pickup address on a host’s order during receipt review", async () => {
  const base = acceptedA3Order({ status: "sending", paymentTiming: "checkout", payBy: null, acceptBy: null }, "initial_payment_review");
  const label = "Building 12, second floor, first door on the left, Davao City";
  jest.mocked(api.getOrder).mockResolvedValue({
    ...base, fulfillmentMode: "pickup", groupOrder: { id: "grp_1" },
    pickup: { lat: 7.07, lng: 125.61, label }, shopName: "Lovis Printshop",
  } as api.Order);
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Payment review")).toBeTruthy();
  expect(screen.getByLabelText("Step 1 of 5: Placed")).toBeTruthy();
  expect(screen.getByText("Lovis Printshop")).toBeTruthy();
  expect(screen.getByText(label).props.numberOfLines).toBeUndefined();
  expect(screen.getByRole("link", { name: "Order details" })).toBeTruthy();
  expect(screen.queryByText("Sent")).toBeNull();
});
