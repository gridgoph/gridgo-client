import { screen, within } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { expressChatFrom, expressMessageFrom } from "@/lib/expressChat";
import { resetServerClock } from "@/lib/serverClock";
import { OPEN_CHAT, seedRequest } from "@/test/expressChatHarness";
import {
  STARTED_LINE,
  discussingOrder,
  loweredChange,
  loweredLine,
  offerLine,
  raisedChange,
  sentDiscussion,
} from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import type { ExpressPriceDiscussion, Order } from "@/lib/api";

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
  respondExpressPriceOffer: jest.fn(),
}));

// gridgo-api#570: a shop's lower price in the chat. Render-only tests: none presses, so they share a file.
beforeEach(() => {
  resetServerClock(0, true);
  seedRequest();
  setServiceFeeSwitch(true);
});

/** The order and chat after the shop's price changes; `lines` follow the card. */
function serve(d: ExpressPriceDiscussion, changes: unknown[], lines: unknown[], orderChanges = true) {
  const order: Order = discussingOrder(d, orderChanges ? ({ priceChanges: changes } as never) : {});
  jest.mocked(api.getOrder).mockResolvedValue(order);
  jest.mocked(api.getExpressShopChat).mockResolvedValue({
    chat: expressChatFrom({ ...OPEN_CHAT, priceDiscussion: { ...d, priceChanges: changes } }),
    messages: [STARTED_LINE, offerLine(d.offer!), ...lines].flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: null,
  });
}

it("a lower price during the talk closes the card: Shop lowered the price, the new total, no Agree or Disagree", async () => {
  const lowered = loweredChange();
  serve(sentDiscussion({ status: "lowered", resolvedAt: lowered.at }), [lowered], [loweredLine(lowered)]);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("SHOP LOWERED THE PRICE")).toBeTruthy();
  expect(screen.getByTestId("price-lowered-total").props.children).toBe("₱29.00");
  // Struck twice: on the lower price's own card, and on the card it replaced.
  expect(screen.getAllByLabelText("was ₱65.00")).toHaveLength(2);
  expect(screen.getByText("Applied at once. No need to agree.")).toBeTruthy();
  expect(screen.getByText("The shop lowered the price to ₱29.00. No need to agree.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Agree/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Disagree" })).toBeNull();
  // Never the server's own sentence as a bubble.
  expect(screen.queryByText("The shop lowered the price.")).toBeNull();
});

it("a lower price after the client agreed replaces the agreed card's total", async () => {
  const lowered = loweredChange();
  serve(sentDiscussion({ status: "agreed", resolvedAt: lowered.at }), [raisedChange(), lowered], [loweredLine(lowered)]);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("The shop lowered the price to ₱29.00. No need to agree.")).toBeTruthy();
  expect(screen.queryByText("You agreed to this price.")).toBeNull();
  // The agreed total is struck through: it is not the price any more.
  expect(screen.getByTestId("price-offer-total").props.accessibilityLabel).toBe("was ₱65.00");
});

// Review of #558, finding 5: the order read is a step behind the chat's.
it("a stale order history never keeps an agreed card the chat's newer lower price replaced", async () => {
  const lowered = loweredChange();
  const d = sentDiscussion({ status: "agreed", resolvedAt: lowered.at });
  jest.mocked(api.getOrder).mockResolvedValue(discussingOrder(d, { priceChanges: [raisedChange()] } as never));
  jest.mocked(api.getExpressShopChat).mockResolvedValue({
    chat: expressChatFrom({ ...OPEN_CHAT, priceDiscussion: { ...d, priceChanges: [raisedChange(), lowered] } }),
    messages: [STARTED_LINE, offerLine(d.offer!), loweredLine(lowered)].flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: null,
  });
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("The shop lowered the price to ₱29.00. No need to agree.")).toBeTruthy();
  expect(screen.queryByText("You agreed to this price.")).toBeNull();
  expect(screen.getByTestId("price-offer-total").props.accessibilityLabel).toBe("was ₱65.00");
  expect(screen.queryByRole("button", { name: /Agree/ })).toBeNull();
});

it("a second lower price updates the total again", async () => {
  const first = loweredChange();
  const second = loweredChange({ id: "lower_2", oldPrintingMinor: 2400, newPrintingMinor: 2000, oldTotalMinor: 2900, newTotalMinor: 2500 });
  serve(sentDiscussion({ status: "agreed" }), [raisedChange(), first, second], [loweredLine(first), loweredLine(second)]);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("The shop lowered the price to ₱25.00. No need to agree.")).toBeTruthy();
  expect(screen.getAllByTestId("price-lowered-total").map((node) => node.props.children)).toEqual(["₱29.00", "₱25.00"]);
});

// 7AF18935: Express names GRIDGO's fee whatever the client fee switch says (captain, 10 Dec 2026).
it("with the client fee switch off, the lower price still names GRIDGO's fee and the printing price", async () => {
  setServiceFeeSwitch(false);
  const lowered = loweredChange();
  serve(sentDiscussion({ status: "lowered" }), [lowered], [loweredLine(lowered)]);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("SHOP LOWERED THE PRICE")).toBeTruthy();
  expect(screen.getByTestId("price-lowered-total").props.children).toBe("₱29.00");
  const card = within(screen.getByTestId("price-lowered-card"));
  expect(card.getByText("GRIDGO service fee")).toBeTruthy();
  expect(card.getByText("₱5.00")).toBeTruthy();
});

it("a lower price with no GRIDGO fee names no fee", async () => {
  setServiceFeeSwitch(false);
  const lowered = loweredChange({ gridgoFeeMinor: 0 });
  serve(sentDiscussion({ status: "lowered" }), [lowered], [loweredLine(lowered)]);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("SHOP LOWERED THE PRICE")).toBeTruthy();
  expect(within(screen.getByTestId("price-lowered-card")).queryByText(/GRIDGO.*fee/i)).toBeNull();
});

it("an older GRIDGO: an agreed card with no price history reads as it always did", async () => {
  serve(sentDiscussion({ status: "agreed" }), [], [], false);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("You agreed to this price.")).toBeTruthy();
  expect(screen.getByTestId("price-offer-total").props.children).toBe("₱65.00");
  expect(screen.queryByText("SHOP LOWERED THE PRICE")).toBeNull();
});

it("a lower-price line without its figures is still a plain line", async () => {
  serve(sentDiscussion({ status: "agreed" }), [], [loweredLine(null)], false);
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("Shop lowered the price")).toBeTruthy();
  expect(screen.queryByTestId("price-lowered-card")).toBeNull();
});
