import { act, fireEvent, screen } from "@testing-library/react-native";

import RefundScreen from "@/app/order/refund";
import * as api from "@/lib/api";
import { refund, refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockParams: { orderId?: string; refundId?: string };
let mockRefresh: () => Promise<void>;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("@/hooks/useLiveRefresh", () => ({
  useLiveRefresh: (_keys: unknown, refresh: () => Promise<void>) => { mockRefresh = refresh; },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(), listOrderRefunds: jest.fn(), withdrawRefund: jest.fn(),
}));

const order = refundOrder({ state: "issue_window_open" });
const open = refund({ kind: "complaint", destination: null });
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { orderId: order.id };
  jest.mocked(api.getOrder).mockResolvedValue(order);
  jest.mocked(api.listOrderRefunds).mockResolvedValue([open]);
});

it("does not request a missing order ID or leave an endless loading state", async () => {
  mockParams = {};
  await renderScreen(<RefundScreen />);
  expect(screen.getByRole("button", { name: "Go to Orders" })).toBeEnabled();
  expect(api.getOrder).not.toHaveBeenCalled();
});

it("never substitutes a different active request when an explicit ID is stale or on another order", async () => {
  mockParams.refundId = "refund_elsewhere";
  jest.mocked(api.listOrderRefunds).mockResolvedValue([open, refund({ orderId: "another", id: "refund_elsewhere" })]);
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("Refund unavailable")).toBeOnTheScreen();
  expect(screen.queryByText("Withdraw request")).toBeNull();
  expect(screen.queryByText("Add receiving QR")).toBeNull();
});

it("locks the account and withdrawal if refresh fails and restores only the latest actions", async () => {
  await renderScreen(<RefundScreen />);
  expect(await screen.findByText("Your refund request is with Operations")).toBeOnTheScreen();
  expect(screen.queryByText(/on hold|job is paused/i)).toBeNull();
  jest.mocked(api.listOrderRefunds).mockRejectedValueOnce(new Error("Unavailable"));
  await act(mockRefresh);
  expect(screen.getByText("Not up to date")).toBeOnTheScreen();
  expect(screen.queryByText("Withdraw request")).toBeNull();
  expect(screen.getByRole("button", { name: "Add receiving QR" })).toBeDisabled();
  await act(mockRefresh);
  expect(screen.getByRole("button", { name: "Withdraw request" })).toBeEnabled();
});

it("closes a pending withdrawal confirmation when a new version arrives", async () => {
  await renderScreen(<RefundScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Withdraw request" }));
  expect(screen.getByText("Withdraw this refund request?")).toBeOnTheScreen();
  jest.mocked(api.listOrderRefunds).mockResolvedValue([{ ...open, version: 2, status: "reviewed" }]);
  await act(mockRefresh);
  expect(screen.queryByText("Withdraw this refund request?")).toBeNull();
  expect(screen.getByRole("button", { name: "Withdraw request" })).toBeEnabled();
  expect(api.withdrawRefund).not.toHaveBeenCalled();
});
