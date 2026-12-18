import { screen } from "@testing-library/react-native";

import OrderTrackerRoute from "@/app/order/tracker";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { blockedOrder, WAIT_MESSAGE } from "@/test/voucherCashBlockedFixtures";

const mockRouter = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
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
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

// The tracker of an order that cannot be paid in cash says so, and never sends the client to the counter with a PIN.
it("shows GRIDGO's message and no PIN hint on the tracker", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(blockedOrder({ pin: true }));
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByText(WAIT_MESSAGE)).toBeTruthy();
  expect(screen.queryByText("Show your PIN at the counter")).toBeNull();
});
