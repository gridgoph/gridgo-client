import { act, screen, waitFor } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { expressChatFrom, expressMessageFrom } from "@/lib/expressChat";
import { resetServerClock } from "@/lib/serverClock";
import { OPEN_CHAT, seedRequest } from "@/test/expressChatHarness";
import { STARTED_LINE, discussingOrder, loweredChange, offerLine, raisedChange, sentDiscussion } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

let mockLoadChat: () => Promise<void> = async () => undefined;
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
// The chat's own read registers for notifications too; that is the one this test drives.
jest.mock("@/hooks/useLiveRefresh", () => ({
  useLiveRefresh: (resources: string[], read: () => Promise<void>) => {
    if (resources.includes("notifications")) mockLoadChat = read;
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getExpressShopChat: jest.fn(),
  sendExpressShopChat: jest.fn(),
  respondExpressPriceOffer: jest.fn(),
}));

beforeEach(() => {
  resetServerClock(0, true);
  seedRequest();
  setServiceFeeSwitch(true);
});

// Review of #558, finding 5: a lower price in the payment window leaves the status `agreed`.
// The chat's new history row alone is news: the order is read again to confirm it.
it("reads the order again when the chat's price history gains a row while the status stays agreed", async () => {
  const d = sentDiscussion({ status: "agreed" });
  jest.mocked(api.getOrder).mockResolvedValue(discussingOrder(d, { priceChanges: [raisedChange()] } as never));
  const chat = (changes: unknown[]) => ({
    chat: expressChatFrom({ ...OPEN_CHAT, priceDiscussion: { ...d, priceChanges: changes } }),
    messages: [STARTED_LINE, offerLine(d.offer!)].flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: null,
  });
  jest.mocked(api.getExpressShopChat).mockResolvedValue(chat([raisedChange()]));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("You agreed to this price.")).toBeTruthy();
  await waitFor(() => expect(api.getOrder).toHaveBeenCalled());
  const before = jest.mocked(api.getOrder).mock.calls.length;
  jest.mocked(api.getExpressShopChat).mockResolvedValue(chat([raisedChange(), loweredChange()]));
  await act(async () => mockLoadChat());
  await waitFor(() => expect(jest.mocked(api.getOrder).mock.calls.length).toBeGreaterThan(before));
  // Once per new row, never per poll.
  const after = jest.mocked(api.getOrder).mock.calls.length;
  await act(async () => mockLoadChat());
  expect(jest.mocked(api.getOrder).mock.calls.length).toBe(after);
});
