import { fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import { acceptFirstOrder, FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));

// Report 2F969819 item 1: after Send, Message opens the order's chat while the shop decides. One press.
it("Message opens the chat with the shop for this order", async () => {
  seedRequest();
  await renderScreen(
    <AcceptFirstScreen order={acceptFirstOrder()} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />,
  );
  fireEvent.press(screen.getByRole("button", { name: "Message Lantaw Prints" }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/order/shop-chat", params: { orderId: "order_1" } });
});
