import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/expressChatHarness";
import { serveDiscussion } from "@/test/priceChatMocks";
import { choiceOrder, mapOrder } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { useExpress } from "@/store/express";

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

// "Find a shop myself": the request's map opens with the asked shop hidden (one press: its own file).
it("opens the map for this request when the client finds a shop", async () => {
  const startRequestPick = jest.fn().mockResolvedValue(null);
  useExpress.setState({ startRequestPick });
  serveDiscussion(choiceOrder());
  const onMap = mapOrder();
  jest.mocked(api.rerouteExpress).mockResolvedValue({ orderId: "order_1", state: "supplier_assigned", expressOrder: onMap.expressOrder as api.ExpressOrder });
  await renderScreen(<ShopChatScreen />);
  const find = await screen.findByRole("button", { name: /^Find a shop myself/ });
  serveDiscussion(onMap);
  fireEvent.press(find);
  await waitFor(() => expect(api.rerouteExpress).toHaveBeenCalledWith("order_1", { action: "find_shop" }));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/express"));
  expect(startRequestPick.mock.calls[0][0].expressOrder.reroute.excludedSupplierIds).toEqual(["shop_a"]);
});
