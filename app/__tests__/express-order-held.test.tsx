import { fireEvent, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { RELEASE_CONFIRMATION } from "@/lib/heldPayment";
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
  listIssues: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({})),
  confirmDelivery: jest.fn(),
}));

it("uses the order's own clock, asks before Got it, and shows the server's release", async () => {
  const due = new Date(Date.now() + 3600000).toISOString();
  const order: api.Order = {
    ...acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open"),
    title: "Prints", rated: true,
    heldPayment: { status: "held", releaseDueAt: due, releasedBy: null, releasedAt: null },
  };
  jest.mocked(api.getOrder).mockResolvedValue(order);
  jest.mocked(api.confirmDelivery).mockResolvedValue({
    ...order, state: "completed", heldPayment: {
      status: "released", releaseDueAt: due, releasedBy: "client", releasedAt: new Date().toISOString(),
    },
  });
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Paid and held by GRIDGO")).toBeTruthy();
  expect(screen.getByTestId("issue-window-countdown")).toBeTruthy();
  expect(screen.getByText("Report a problem")).toBeTruthy();
  fireEvent.press(screen.getByText("Got it"));
  expect(await screen.findByText(RELEASE_CONFIRMATION)).toBeTruthy();
  expect(api.confirmDelivery).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText("Yes, everything is fine"));
  expect(await screen.findByText("Payment released")).toBeTruthy();
  expect(api.confirmDelivery).toHaveBeenCalledWith(order.id);
});
