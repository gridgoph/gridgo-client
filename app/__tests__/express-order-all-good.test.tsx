import { fireEvent, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { CLOSE_AS_FINE_BODY } from "@/lib/issueWindow";
import { acceptedA3Order } from "@/test/expressOrderA3";
import { useSurvey } from "@/store/survey";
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

// prodqa 1206: All good on a pick-up asks the same close-as-fine question a delivery does.
it("asks before closing a picked-up Express order as fine", async () => {
  const order = { ...acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open"), fulfillmentMode: "pickup", rated: true } as api.Order;
  jest.mocked(api.getOrder).mockResolvedValue(order);
  await renderScreen(<ExpressOrderRoute />);
  fireEvent.press(await screen.findByRole("button", { name: "All good" }));
  expect(await screen.findByText("Yes, everything is fine")).toBeTruthy();
  // Review of #555 (B2): it says what closing does, and promises no payout.
  expect(screen.getByText(CLOSE_AS_FINE_BODY)).toBeTruthy();
  expect(CLOSE_AS_FINE_BODY).not.toMatch(/paid|payout/i);
  expect(api.confirmDelivery).not.toHaveBeenCalled();
});

it("opens the selected pickup’s report without closing the order", async () => {
  useSurvey.getState().reset();
  const order = acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open");
  jest.mocked(api.getOrder).mockResolvedValue({ ...order, fulfillmentMode: "pickup", rated: true });
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("link", { name: "Report a problem" }));
  expect(useSurvey.getState().reportIntent).toBe(order.id);
  expect(api.confirmDelivery).not.toHaveBeenCalled();
});

it("keeps a previous report visible in Express when the order has no payment hold field", async () => {
  const order = acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open");
  jest.mocked(api.getOrder).mockResolvedValue({ ...order, fulfillmentMode: "pickup", rated: true });
  jest.mocked(api.listIssues).mockResolvedValueOnce([{ orderId: order.id, status: "open" } as api.Issue]);
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByRole("button", { name: "View your report" })).toBeEnabled();
  expect(screen.queryByText("All good")).toBeNull();
});
