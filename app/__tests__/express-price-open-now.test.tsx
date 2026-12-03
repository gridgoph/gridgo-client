import { screen } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { serveDiscussion } from "@/test/priceChatMocks";
import { discussingOrder, sentDiscussion } from "@/test/priceDiscussionFixtures";
import { useExpressRequest } from "@/store/expressRequest";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ orderId: "order_1" }),
    useRouter: () => router,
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
  getCatalogShop: jest.fn(),
}));

// Review of #519: opened from Orders or Alerts this phone has no shop card; GRIDGO's hours say it.
it("says Open now from GRIDGO's own shop hours when the chat is opened without the map", async () => {
  resetServerClock(0, true);
  useExpressRequest.setState({ requests: {} });
  jest.mocked(api.getCatalogShop).mockResolvedValue({ supplierId: "shop_a", shopName: "Lantaw Prints", shop: null, media: [], categories: [], services: [], hours: { isOpenNow: true, temporarilyClosed: false } } as never);
  serveDiscussion(discussingOrder(sentDiscussion()));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("Open now")).toBeTruthy();
  expect(api.getCatalogShop).toHaveBeenCalledWith("shop_a");
});
