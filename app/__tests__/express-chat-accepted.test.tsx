import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { expressChatFrom, expressMessageFrom } from "@/lib/expressChat";
import { acceptedOrder } from "@/test/acceptFirstFixtures";
import { ACCEPTED_LINE, CHAT_MESSAGES, OPEN_CHAT, PRINT, seedRequest } from "@/test/expressChatHarness";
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
}));

// Report 2F969819 item 6e: after acceptance the client sees who at the shop answered. One press: last.
it("says the shop accepted as a line, explains the team note, and sends a quick reply by its code", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([], { printSettings: PRINT as never }));
  const chat = expressChatFrom(OPEN_CHAT);
  jest.mocked(api.getExpressShopChat).mockResolvedValue({
    chat,
    messages: [...CHAT_MESSAGES.slice(0, 2), ACCEPTED_LINE].flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: null,
  });
  jest.mocked(api.sendExpressShopChat).mockResolvedValue({
    chat,
    message: expressMessageFrom({ id: "m9", body: "Is it ready?", mine: true, createdAt: "2026-11-30T06:55:00.000Z" }),
  });
  await renderScreen(<ShopChatScreen />);

  expect(await screen.findByText("Sample Print Hub accepted your order")).toBeTruthy();
  expect(screen.getByText("Accepted · pay to start printing")).toBeTruthy();
  expect(screen.queryByText("Chat opens once your order is sent")).toBeNull();
  expect(
    screen.getByLabelText("Anyone on the shop team can reply. You see who answered. Numbers and payment QR codes stay hidden."),
  ).toBeTruthy();

  fireEvent.press(screen.getByRole("button", { name: "Send: Is it ready?" }));
  await waitFor(() => expect(api.sendExpressShopChat).toHaveBeenCalledWith("order_1", { quickMessage: { code: "is_ready" } }));
  // The chip and the sent bubble.
  await waitFor(() => expect(screen.getAllByText("Is it ready?")).toHaveLength(2));
});
