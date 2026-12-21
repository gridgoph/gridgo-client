import { fireEvent, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import OrderDetailScreen from "@/app/order/[id]";
import type { Order } from "@/lib/api";
import { useOrderSections } from "@/store/orderSections";
import { readyPickup } from "@/test/pickupRouteFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "order_1", full: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock("@/lib/api", () => require("@/test/orderScreenMocks").orderScreenApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const NO_PHOTO = { status: "waiting_for_photo", photos: [] } as unknown as Order["productionProgress"];

async function open(order: Order, history = false) {
  useOrderSections.setState((state) => ({ open: { ...state.open, history } }));
  api.listOrderRefunds.mockResolvedValue([]);
  api.listOrderIssues?.mockResolvedValue?.([]);
  api.getOrder.mockResolvedValue(order);
  await renderScreen(<OrderDetailScreen />);
  // Astra opened it from "View details".
  await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
  await screen.findByLabelText(/^Latest progress/, { includeHiddenElements: true });
}

function said(text: RegExp): boolean {
  return screen
    .queryAllByText(/.+/, { includeHiddenElements: true })
    .some((node) => text.test(String([node.props.children].flat().join(""))) || text.test(node.props.accessibilityLabel ?? ""))
    || screen.queryAllByLabelText(text, { includeHiddenElements: true }).length > 0;
}

beforeEach(() => {
  // Astra's view: text 2.0 on a 320dp page.
  Dimensions.set({ window: { width: 320, height: 800, scale: 2, fontScale: 2 } });
});

/*
  Astra, dev-layout-20261219: View details on a fully paid, collected Express job with no
  production photo read "Order completed", "Collected, Step 4 of 4" and "Waiting for a
  progress photo", as if work were still pending. A closed job says nothing about a photo.
*/
describe.each([
  ["completed", false],
  ["completed", true],
  ["payout_released", true],
])("a collected Express job, %s, no production photo (history open: %s)", (state, history) => {
  it("does not say it is waiting for a progress photo", async () => {
    await open(readyPickup({ status: "collected" }, { state, paymentStatus: "paid", productionProgress: NO_PHOTO } as Partial<Order>), history);

    expect(said(/Latest progress/)).toBe(true);
    expect(said(/Waiting for a progress photo/)).toBe(false);
    expect(said(/No photo came in/)).toBe(false);
  });
});

it("still says a photo is missing while the job is open: delivered, inside the issue window", async () => {
  await open(
    readyPickup({}, {
      orderType: undefined,
      expressOrder: undefined,
      fulfillmentMode: "delivery",
      paymentStatus: "paid",
      state: "issue_window_open",
      productionProgress: NO_PHOTO,
    } as Partial<Order>),
  );
  expect(said(/Waiting for a progress photo/)).toBe(true);
});
