import { act, fireEvent, screen } from "@testing-library/react-native";

import RefundRequestScreen from "@/app/order/refund-request";
import { refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

/*
  gg-e2e-dev-run-e C8 (shots 129, 131): typing "Tell Operations what happened" at 80 ms
  a key kept only the first letter. Every letter was draft state read by the
  whole refund screen, so each one redrew the policy, the kind and wallet
  pickers, the photos and the QR card before the field could take the next
  key: the same loss the rider app fixed in gridgo-rider#251/#254. Now the
  field owns its partial text and the screen only learns what it must say
  (nothing to send yet, or the name is fine), so a letter redraws the field.
*/

const mockRenders = { photos: 0 };
jest.mock("@/components/EvidencePhotoList", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const actual = jest.requireActual("@/components/EvidencePhotoList").EvidencePhotoList;
  return {
    EvidencePhotoList: (props: object) => {
      mockRenders.photos += 1;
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

it("keeps every key of the reason at 80 ms a key, redrawing only the field", async () => {
  api.getOrder.mockResolvedValue(
    refundOrder({ state: "issue_window_open", issueWindowExpiresAt: "2099-09-29T09:00:00+08:00" }),
  );
  api.listOrderRefunds.mockResolvedValue([]);
  await renderScreen(
<RefundRequestScreen />
  );
  const field = await screen.findByLabelText("Tell Operations what happened");
  await wait(0);
  mockRenders.photos = 0;

  const name = "The flyers came cut short";
  for (let index = 1; index <= name.length; index += 1) {
    fireEvent.changeText(field, name.slice(0, index));
    await wait(KEY_GAP_MS);
  }

  expect(screen.getByLabelText("Tell Operations what happened").props.value).toBe(name);
  // The photos redraw only when the reason's verdict changes
  // (empty, then too short, then fine), never for a letter (before: 50).
  expect(mockRenders.photos).toBe(2);
});
