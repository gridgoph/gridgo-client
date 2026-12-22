import { fireEvent, screen } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { expressChatFrom } from "@/lib/expressChat";
import { acceptedOrder } from "@/test/acceptFirstFixtures";
import { OPEN_CHAT, PRINT, seedRequest } from "@/test/expressChatHarness";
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
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getExpressShopChat: jest.fn(),
  sendExpressShopChat: jest.fn(),
}));

it("keeps print details handy without covering the conversation or sending the draft", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([], { printSettings: PRINT as never }, { state: "payment_authorized" }));
  jest.mocked(api.getExpressShopChat).mockResolvedValue({ chat: expressChatFrom(OPEN_CHAT), messages: [], nextAfter: null });
  await renderScreen(<ShopChatScreen />);

  expect(await screen.findByText("Order accepted")).toBeTruthy();
  expect(screen.queryByText("Printing now")).toBeNull();
  const input = await screen.findByLabelText("Message about your order");
  expect(screen.getByRole("button", { name: /^Send: Is it ready/ })).toBeTruthy();
  await fireEvent.changeText(input, "Please check page three");
  expect(screen.queryByRole("button", { name: /^Send: Is it ready/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  await fireEvent.press(screen.getByRole("button", { name: /^Order accepted/ }));
  expect(await screen.findByText("Print details")).toBeTruthy();
  expect(screen.getByText(/12 pages · A4 · B&W/)).toBeTruthy();
  expect(api.sendExpressShopChat).not.toHaveBeenCalled();
});
