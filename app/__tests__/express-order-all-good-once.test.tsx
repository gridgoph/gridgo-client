import { fireEvent, screen } from "@testing-library/react-native";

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
  listIssues: jest.fn(async () => []),
  listOrderRefunds: jest.fn(async () => []),
  confirmDelivery: jest.fn(),
}));

// Review of #555 (B2): two quick presses on Yes send one request. Presses more than once: one test in this file.
it("sends one confirmation for two quick presses", async () => {
  jest.mocked(api.confirmDelivery).mockReturnValue(new Promise(() => {}));
  const order = { ...acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open"), fulfillmentMode: "pickup", rated: true } as api.Order;
  jest.mocked(api.getOrder).mockResolvedValue(order);
  await renderScreen(<ExpressOrderRoute />);
  fireEvent.press(await screen.findByRole("button", { name: "All good" }));
  const yes = await screen.findByRole("button", { name: "Yes, everything is fine" });
  fireEvent.press(yes);
  fireEvent.press(yes);
  expect(api.confirmDelivery).toHaveBeenCalledTimes(1);
});
