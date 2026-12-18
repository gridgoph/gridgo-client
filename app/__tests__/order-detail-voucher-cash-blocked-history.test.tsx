import { screen, within } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import {
  VOUCHER_CASH_BLOCKED_TITLE,
  VOUCHER_CASH_PAST_PAYMENT,
  VOUCHER_CASH_WAIT_LINE,
} from "@/lib/voucherCashBlocked";
import { useOrderSections } from "@/store/orderSections";
import { renderScreen } from "@/test/renderScreen";
import { qaBlockedOrder } from "@/test/voucherCashBlockedFixtures";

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

/** Every text in the history, top to bottom. */
function historyTexts(): string[] {
  const lead = screen.getByTestId("order-timeline-lead");
  const list = lead.parent!;
  return within(list as never)
    .getAllByText(/.+/)
    .map((node) => String([node.props.children].flat().join("")));
}

// dev-vouchercash-20261218b: with Full history open (a remembered preference; a clean install
// folds it), the history still led with "Waiting for payment" on a blocked order, old PIN or
// none. The timeline is the server's plain projection: { at, state, note } per step.
describe.each([
  ["no PIN", false],
  ["an old PIN", true],
])("a blocked order with %s, full history open", (_name, pin) => {
  it("leads with the hold and keeps the payment step as a past step", async () => {
    useOrderSections.setState((state) => ({ open: { ...state.open, history: true } }));
    api.listOrderRefunds.mockResolvedValue([]);
    api.getOrder.mockResolvedValue(qaBlockedOrder({ pin }));
    await renderScreen(<OrderDetailScreen />);

    const lead = await screen.findByTestId("order-timeline-lead");
    expect(within(lead).getByText(VOUCHER_CASH_BLOCKED_TITLE)).toBeTruthy();
    expect(within(lead).getByText(`Now · ${VOUCHER_CASH_WAIT_LINE}`)).toBeTruthy();

    // The real history stays, in the server's words and order, under the hold.
    const texts = historyTexts();
    const at = (text: string) => texts.findIndex((line) => line === text);
    expect(at(VOUCHER_CASH_BLOCKED_TITLE)).toBe(0);
    expect(at("Waiting for payment")).toBeGreaterThan(0);
    expect(at("Order submitted")).toBeGreaterThan(at("Waiting for payment"));
    // ...and the payment step says it no longer applies.
    expect(texts[at("Waiting for payment") + 2]).toBe(VOUCHER_CASH_PAST_PAYMENT);
    expect(screen.getAllByText(VOUCHER_CASH_PAST_PAYMENT)).toHaveLength(1);
  });
});
