import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import RefundRequestScreen from "@/app/order/refund-request";
import { paidComplaint, refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockRedirect = jest.fn();
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  Redirect: (props: unknown) => { mockRedirect(props); return null; },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ orderId: "ord_refund_1" }),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getOrder: jest.fn(), listOrderRefunds: jest.fn(), requestRefund: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

it("takes a stale request link to the paid complaint instead of a second form", async () => {
  api.getOrder.mockResolvedValue(refundOrder({ state: "completed", issueWindowExpiresAt: "2099-09-29T09:00:00Z" }));
  api.listOrderRefunds.mockResolvedValue([paidComplaint()]);
  await renderScreen(<RefundRequestScreen />);
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith({
    href: { pathname: "/order/refund", params: { orderId: "ord_refund_1", refundId: "refund_1" } },
  }));
  expect(screen.queryByText("Send refund request")).toBeNull();
});

it("explains a partial refund and the deadline before asking anything", async () => {
  api.getOrder.mockResolvedValue(
    refundOrder({
      state: "issue_window_open",
      issueWindowOpenedAt: "2026-09-28T09:00:00+08:00",
      issueWindowExpiresAt: "2099-09-29T09:00:00+08:00",
    }),
  );
  api.listOrderRefunds.mockResolvedValue([]);
  await renderScreen(<RefundRequestScreen />);

  expect(await screen.findByText("What happened?")).toBeTruthy();
  expect(screen.getByText(/Work already done may reduce/)).toBeTruthy();
  expect(screen.getByText(/Request by .*2099/)).toBeTruthy();
  expect(screen.queryByText("Upload receiving QR")).toBeNull();
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

  const reason = "The flyers arrived damaged.";
  await fireEvent.changeText(screen.getByLabelText("Tell Operations what happened"), reason);
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByRole("button", { name: "Upload receiving QR" })).toBeTruthy();
  expect(screen.getByLabelText("This receiving account is mine")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send refund request" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Edit request" }));
  expect(screen.getByLabelText("Tell Operations what happened").props.value).toBe(reason);
  expect(api.requestRefund).not.toHaveBeenCalled();
});
