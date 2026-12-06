import { fireEvent, screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/acceptFirstFixtures";
import { releasedRejection } from "@/test/receiptRejectionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn(), back: () => mockBack(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    // Opened from order details' Send a new receipt.
    useLocalSearchParams: () => ({ id: "order_1", receipt: "1", from: "order" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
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

// Review finding 8: one receipt destination. One press per file.
it("Order details goes back to the order screen underneath instead of stacking another", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(releasedRejection("production"));
  await renderScreen(<ExpressOrderRoute />);
  fireEvent.press(await screen.findByRole("link", { name: "Order details" }));
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
});
