import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { checkedRejection } from "@/test/receiptRejectionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: (...args: unknown[]) => mockPush(...args), replace: (...args: unknown[]) => mockReplace(...args), back: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    useIsFocused: () => true,
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
}));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

// Closing review of gridgo-client#557, item 6: the request moved to a new attempt while
// GRIDGO kept the receipt sent for this one. No presses here.
it("shows the kept receipt before following the move, with one button to the new attempt", async () => {
  const order = { ...checkedRejection(), state: "cancelled" } as api.Order;
  const express = order.expressOrder as api.ExpressOrder;
  jest.mocked(api.getOrder).mockResolvedValue({
    ...order,
    payments: { initial: { ...order.payments!.initial!, rejectedAt: null, rejectionReason: null } },
    expressOrder: {
      ...express,
      status: "moved",
      request: { ...express.request!, nextOrderId: "order_2" },
      payment: { ...express.payment!, options: null, lateReceipt: { at: "x", reason: "cancelled", status: "ops_review" } },
    },
  } as api.Order);
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("GRIDGO is checking the receipt you sent")).toBeTruthy();
  expect(screen.getByText(/the earlier attempt/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Open the new attempt" })).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(screen.queryByText("Add your receipt")).toBeNull();
});
