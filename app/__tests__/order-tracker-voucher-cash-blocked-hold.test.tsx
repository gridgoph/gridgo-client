import { screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import OrderTrackerRoute from "@/app/order/tracker";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { blockedOrder } from "@/test/voucherCashBlockedFixtures";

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

// dev-vouchercash-20261218 failure 2: "Ready for pickup" stayed current beside the warning, and at
// text 2.0 the footer cut "Message the shop" and "Call in app" to "Message" and "Call in".
it("holds the ready step and stacks whole footer labels at text 2.0", async () => {
  Dimensions.set({ window: { width: 360, height: 800, scale: 2, fontScale: 2 } });
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(blockedOrder({ pin: true }));
  await renderScreen(<OrderTrackerRoute />);
  expect(await screen.findByTestId("tracker-held-ready")).toBeTruthy();
  expect(screen.getByTestId("tracker-step-ready").props.children).toBe("On hold");
  expect(screen.queryByText("Ready for pickup")).toBeNull();
  expect(screen.queryByText("READY SINCE")).toBeNull();
  expect(screen.getByTestId("tracker-footer-stacked")).toBeTruthy();
  expect(screen.getByText("Message the shop")).toBeTruthy();
  expect(screen.getByText("Call in app")).toBeTruthy();
});
