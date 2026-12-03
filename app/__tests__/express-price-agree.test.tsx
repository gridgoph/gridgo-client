import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/expressChatHarness";
import { serveDiscussion } from "@/test/priceChatMocks";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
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

// 14BC3220 step 6: Agree accepts at the new price and the client goes to Pay (one press: its own file).
it("agrees to the card it was shown and goes back to Pay with the five minutes", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  const paying = acceptedOrder([QR_OPTION], {}, { totalMinor: 6500 });
  jest.mocked(api.respondExpressPriceOffer).mockResolvedValue({ orderId: "order_1", state: "awaiting_initial_payment", expressOrder: paying.expressOrder as api.ExpressOrder });
  await renderScreen(<ShopChatScreen />);
  fireEvent.press(await screen.findByRole("button", { name: "Agree · ₱65.00" }));
  await waitFor(() => expect(api.respondExpressPriceOffer).toHaveBeenCalledWith("order_1", { offerId: "offer_1", decision: "agree" }));
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1" } }));
});
