import { screen, waitFor } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/expressChatHarness";
import { serveDiscussion } from "@/test/priceChatMocks";
import { discussingOrder, sentDiscussion } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ orderId: "order_1" }),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("react-native-keyboard-controller", () => {
  const { View } = jest.requireActual("react-native");
  return { KeyboardAvoidingView: View };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getExpressShopChat: jest.fn(),
  sendExpressShopChat: jest.fn(),
  respondExpressPriceOffer: jest.fn(),
  rerouteExpress: jest.fn(),
  cancelExpressRequest: jest.fn(),
}));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

// Review of #519: a refresh that fails after a good one unconfirms the card (render-only).
it("takes Agree and Disagree away again when a later refresh fails, and offers Try again", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  // The first read confirms; every read after it fails.
  jest
    .mocked(api.getOrder)
    .mockReset()
    .mockResolvedValueOnce(discussingOrder(sentDiscussion()))
    .mockRejectedValue(new Error("offline"));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("NEW PRICE FROM LANTAW PRINTS")).toBeTruthy();
  // The chat hearing the card asks for a second read, which fails.
  await waitFor(() => expect(jest.mocked(api.getOrder).mock.calls.length).toBeGreaterThanOrEqual(2));
  expect(await screen.findByText("Could not check this price is still open.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Agree · ₱65.00" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Disagree" })).toBeNull();
});
