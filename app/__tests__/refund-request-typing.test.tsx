import { act, fireEvent, screen } from "@testing-library/react-native";

import RefundRequestScreen from "@/app/order/refund-request";
import { useRefundDraft } from "@/store/refundDraft";
import { refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

/*
  gg-e2e-dev-run-e C8 (shots 129, 131): typing "Name on the account" at 80 ms
  a key kept only the first letter. Every letter was draft state read by the
  whole refund screen, so each one redrew the policy, the kind and wallet
  pickers, the photos and the QR card before the field could take the next
  key: the same loss the rider app fixed in gridgo-rider#251/#254. Now the
  field owns its partial text and the screen only learns what it must say
  (nothing to send yet, or the name is fine), so a letter redraws the field.
*/

const mockRenders = { pickers: 0 };
jest.mock("@/components/form/OptionPicker", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const actual = jest.requireActual("@/components/form/OptionPicker").OptionPicker;
  return {
    OptionPicker: (props: object) => {
      mockRenders.pickers += 1;
      return React.createElement(actual, props);
    },
  };
});
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ orderId: "ord_refund_1" }),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getOrder: jest.fn(), listOrderRefunds: jest.fn(), requestRefund: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const KEY_GAP_MS = 80;
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

it("keeps every key of the account name at 80 ms a key, redrawing only the field", async () => {
  api.getOrder.mockResolvedValue(
    refundOrder({ state: "issue_window_open", issueWindowExpiresAt: "2099-09-29T09:00:00+08:00" }),
  );
  api.listOrderRefunds.mockResolvedValue([]);
  useRefundDraft.setState({ scope: "request:ord_refund_1", reason: "The flyers were cut too short." });
  await renderScreen(<RefundRequestScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  const field = await screen.findByLabelText("Name on the account");
  await wait(0);
  mockRenders.pickers = 0;

  const name = "Sample Santos";
  for (let index = 1; index <= name.length; index += 1) {
    fireEvent.changeText(field, name.slice(0, index));
    await wait(KEY_GAP_MS);
  }

  expect(screen.getByLabelText("Name on the account").props.value).toBe(name);
  // The wallet picker redraws once, when the name stops being
  // missing, never for a letter (before: both on each of the 13 keys, 26).
  expect(mockRenders.pickers).toBe(1);
});
