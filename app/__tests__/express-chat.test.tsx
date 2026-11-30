import { screen } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import type { ReactElement } from "react";

import * as api from "@/lib/api";
import { expressChatFrom, expressMessageFrom } from "@/lib/expressChat";
import { CHAT_MESSAGES, OPEN_CHAT, seedRequest, waitingChatOrder } from "@/test/expressChatHarness";
import { renderScreen } from "@/test/renderScreen";

const mockStackScreen = jest.fn((_props: { options?: Record<string, unknown> }) => null);

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: (props: { options?: Record<string, unknown> }) => mockStackScreen(props) },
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

// Report 2F969819 / gridgo-client#482: chat opens after Send, while the shop decides.
it("opens on the shop, the order bar, the conversation with a hidden number, quick replies and the composer", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(waitingChatOrder());
  jest.mocked(api.getExpressShopChat).mockResolvedValue({
    chat: expressChatFrom(OPEN_CHAT),
    messages: CHAT_MESSAGES.flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: null,
  });
  await renderScreen(<ShopChatScreen />);

  expect(await screen.findByText("Pwede i-staple by set? 3 sets.")).toBeTruthy();
  expect(screen.getByText(/^Waiting for them to accept · \d:\d\d$/)).toBeTruthy();
  expect(screen.getByText("Class-Report.pdf · 12 pages · A4 · B&W")).toBeTruthy();
  expect(screen.getByText("Chat opens once your order is sent")).toBeTruthy();
  // The staff member's first name and the shop over the reply.
  expect(screen.getByText("Mila")).toBeTruthy();
  expect(screen.getByText("Yes po, ₱1 per set. Ready in 10 mins.")).toBeTruthy();
  // The number the server removed reads as a chip, never the marker.
  expect(screen.getByText("If may problema text me at")).toBeTruthy();
  expect(screen.getByLabelText("number hidden")).toBeTruthy();
  expect(screen.queryByText(/\[number hidden\]/)).toBeNull();
  expect(screen.getByLabelText("Numbers, wallet numbers and payment QR codes are hidden. Keep the chat about the job.")).toBeTruthy();
  for (const reply of ["Can you staple it?", "Colour cover only", "Is it ready?"]) {
    expect(screen.getByRole("button", { name: `Send: ${reply}` })).toBeTruthy();
  }
  expect(screen.getByPlaceholderText("Message about your order")).toBeTruthy();

  // The header names the shop; Call is off until calling is built.
  const options = mockStackScreen.mock.calls.map(([props]) => props.options).filter(Boolean).at(-1) as Record<string, unknown>;
  expect(options.title).toBe("Lantaw Prints");
  await renderScreen((options.headerRight as () => ReactElement)());
  const call = screen.getByRole("button", { name: "Call Lantaw Prints" });
  expect(call.props.accessibilityHint).toBe("Calls come in a later update");
  expect(call.props.accessibilityState).toMatchObject({ disabled: true });
});
