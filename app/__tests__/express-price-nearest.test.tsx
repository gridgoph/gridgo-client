import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { seedRequest } from "@/test/expressChatHarness";
import { serveDiscussion } from "@/test/priceChatMocks";
import { choiceOrder, discussingOrder, sentDiscussion } from "@/test/priceDiscussionFixtures";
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

// P1-R5: render-only first; the one press stays last.
it("offers the nearest shop at the client's price, the map with this shop hidden, and Cancel request", async () => {
  serveDiscussion(choiceOrder("timed_out"));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("No problem. Where should it go?")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Send to nearest shop at my price\. Next open shop near you, same printing price\. They get 1 minute to accept\.$/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Find a shop myself\. .*Lantaw Prints is hidden for this order\.$/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cancel request" })).toBeTruthy();
});

it("sends it to the nearest shop at the same price and hands the move to the order screen", async () => {
  serveDiscussion(choiceOrder());
  const next = discussingOrder(sentDiscussion());
  jest.mocked(api.rerouteExpress).mockResolvedValue({ orderId: "order_2", state: "supplier_assigned", expressOrder: next.expressOrder as api.ExpressOrder });
  await renderScreen(<ShopChatScreen />);
  fireEvent.press(await screen.findByRole("button", { name: /^Send to nearest shop at my price/ }));
  await waitFor(() => expect(api.rerouteExpress).toHaveBeenCalledWith("order_1", { action: "same_price" }));
  // Back to this order's own screen, which follows the move itself: one stack entry, never two.
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1" } }));
  expect(mockRouter.replace).not.toHaveBeenCalled();
});
