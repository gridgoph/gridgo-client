import { cleanup, fireEvent, screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import { useSurvey } from "@/store/survey";
import { completedOrder, receivedOrder } from "@/test/receivedOrder";
import { paidComplaint } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "ord_refund_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock("@/lib/api", () => require("@/test/orderScreenMocks").orderScreenApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

afterEach(async () => {
  await cleanup();
});

beforeEach(() => {
  useSurvey.getState().reset();
  api.listOrderRefunds.mockResolvedValue([]);
});

it("opens Help from the refund deadline on Status", async () => {
  api.getOrder.mockResolvedValue(receivedOrder());
  await renderScreen(<OrderDetailScreen />);

  await fireEvent.press(await screen.findByText(/^Refunds until /));

  // The refund, with its deadline, and the way to Operations.
  expect(await screen.findByText("Request a refund")).toBeTruthy();
  expect(screen.getByText(/^Ask by /)).toBeTruthy();
  expect(screen.getByText("Message GRIDGO")).toBeTruthy();
  expect(screen.queryByText("Specifications")).toBeNull();
});

it("leads with a paid complaint even if the issue still says open, keeping Help for other problems", async () => {
  api.getOrder.mockResolvedValue(completedOrder({
    refundDisposition: "fulfilled_with_refund",
    issueWindowExpiresAt: new Date(Date.now() + 3600000).toISOString(),
  }));
  api.listIssues.mockResolvedValue([{ status: "open", createdAt: "2026-09-28T09:00:00+08:00" }]);
  api.listOrderRefunds.mockResolvedValue([paidComplaint()]);
  await renderScreen(<OrderDetailScreen />);

  expect(await screen.findByText("Refunded ₱710.00")).toBeTruthy();
  expect(screen.getByText(/29.*Sep.*2026|Sep.*29.*2026/)).toBeTruthy();
  expect(screen.getByText(/delivered.*report is settled/i)).toBeTruthy();
  expect(screen.queryByText(/still with Operations|cancelled|request a refund/i)).toBeNull();
  expect(screen.queryByText(/^Refunds until /)).toBeNull();
  await fireEvent.press(screen.getByRole("tab", { name: "Help" }));
  expect(await screen.findByText("Message GRIDGO")).toBeTruthy();
  expect(screen.queryByText("Request a refund")).toBeNull();
});
