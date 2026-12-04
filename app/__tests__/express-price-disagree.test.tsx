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

// 14BC3220 step 7 (P1-R5): Disagree opens "Where should it go?" in the chat (one press: its own file).
it("disagrees and asks where the order goes, with the client's price kept", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  const choosing = choiceOrder();
  jest.mocked(api.respondExpressPriceOffer).mockResolvedValue({ orderId: "order_1", state: "supplier_assigned", expressOrder: choosing.expressOrder as api.ExpressOrder });
  await renderScreen(<ShopChatScreen />);
  const disagree = await screen.findByRole("button", { name: "Disagree" });
  // From here GRIDGO's reads say what the answer did.
  serveDiscussion(choosing);
  fireEvent.press(disagree);
  await waitFor(() => expect(api.respondExpressPriceOffer).toHaveBeenCalledWith("order_1", { offerId: "offer_1", decision: "disagree" }));
  expect(await screen.findByText("No problem. Where should it go?")).toBeTruthy();
  expect(screen.getByText("No deal with Lantaw Prints. Your price stays ₱43.50. Nothing is charged.")).toBeTruthy();
});
