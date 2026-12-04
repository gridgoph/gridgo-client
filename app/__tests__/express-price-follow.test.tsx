import { screen, waitFor } from "@testing-library/react-native";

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

// Render-only: no press in this file.
it("follows GRIDGO's own move when the minute on the sheet runs out", async () => {
  const moved = choiceOrder();
  moved.state = "cancelled";
  moved.expressOrder = {
    ...(moved.expressOrder as api.ExpressOrder),
    status: "moved",
    request: { requestId: "order_1", attempt: 1, previousOrderId: null, nextOrderId: "order_2", shopInRound: 1, shopsPerRound: 3 },
    reroute: { ...(moved.expressOrder?.reroute as api.ExpressReroute), status: "moved", nextOrderId: "order_2" },
  };
  serveDiscussion(moved);
  await renderScreen(<ShopChatScreen />);
  // Back to this order's own screen, which follows the move itself: one stack entry, never two.
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1" } }));
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(screen.queryByText("No problem. Where should it go?")).toBeNull();
});

it("opens a Plans order's map by itself, with no sheet to choose from", async () => {
  const startRequestPick = jest.fn().mockResolvedValue(null);
  useExpress.setState({ startRequestPick });
  serveDiscussion(mapOrder());
  await renderScreen(<ShopChatScreen />);
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/express"));
  expect(startRequestPick).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("No problem. Where should it go?")).toBeNull();
});
