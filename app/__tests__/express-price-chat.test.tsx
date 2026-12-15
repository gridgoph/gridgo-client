import { screen } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import { ExpressChat } from "@/components/express/ExpressChat";
import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { seedRequest } from "@/test/expressChatHarness";
import { serveDiscussion } from "@/test/priceChatMocks";
import { PLANS, discussingOrder, discussion, priceOffer, sentDiscussion } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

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

// Report 14BC3220 (P1-R4). Render-only tests: none presses, so they share a file.
beforeEach(() => {
  // A phone that has read GRIDGO's time; the browser case is its own test.
  resetServerClock(0, true);
  seedRequest();
  setServiceFeeSwitch(true);
});

it("opens on the yellow bar with the listed price, the time pill and the shop's opening line", async () => {
  serveDiscussion(discussingOrder());
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("Lantaw Prints wants to discuss the price")).toBeTruthy();
  expect(screen.getByTestId("price-discussion-bar")).toBeTruthy();
  expect(screen.getByText(/Listed price ₱36\.00 \(₱3\.00 per page\)/)).toBeTruthy();
  expect(screen.getByLabelText(/^[0-5]:\d\d left to agree a price$/)).toBeTruthy();
  // Price talk only: no stapling quick replies, no "opens once sent" line, no waiting bar.
  expect(screen.queryByRole("button", { name: "Send: Can you staple it?" })).toBeNull();
  expect(screen.queryByText("Chat opens once your order is sent")).toBeNull();
  expect(screen.queryByText(/Waiting for them to accept/)).toBeNull();
  expect(screen.getByPlaceholderText("Message")).toBeTruthy();
});

it("draws the shop's card with the old and new price, the fee, the new total, Disagree and Agree", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("NEW PRICE FROM LANTAW PRINTS")).toBeTruthy();
  expect(screen.getByText(/No deal in time\? We send it to the nearest shop at your price\./)).toBeTruthy();
  expect(screen.getByText("Heavy ink or photos.")).toBeTruthy();
  expect(screen.getByText("Printing · 12 pages")).toBeTruthy();
  expect(screen.getByLabelText("was ₱36.00")).toBeTruthy();
  expect(screen.getByText("₱54.00")).toBeTruthy();
  expect(screen.getByText("₱3.00 → ₱4.50 per page")).toBeTruthy();
  expect(screen.getByLabelText("was ₱7.50")).toBeTruthy();
  expect(screen.getByText("₱11.00")).toBeTruthy();
  expect(screen.getByTestId("price-offer-total").props.children).toBe("₱65.00");
  expect(await screen.findByRole("button", { name: "Agree · ₱65.00" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Disagree" })).toBeTruthy();
});

it("tells a Plans client a timeout goes to the map, and prices per sheet", async () => {
  const offer = priceOffer({
    product: PLANS,
    oldPrice: { printingMinor: 7000, perUnitMinor: 3500, gridgoFeeMinor: 1400 },
    newPrice: { printingMinor: 9000, perUnitMinor: 4500, gridgoFeeMinor: 1800 },
    totalMinor: 10800,
  });
  serveDiscussion(discussingOrder(sentDiscussion({ product: PLANS, offer })));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText(/No deal in time\? You pick another shop on the map\./)).toBeTruthy();
  expect(screen.getByText("₱35.00 → ₱45.00 per sheet")).toBeTruthy();
});

it("holds Agree and Disagree until a fresh read of the order confirms the card", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  const order = discussingOrder(sentDiscussion());
  await renderScreen(<ExpressChat order={order} knownName="Lantaw Prints" openNow onBack={jest.fn()} orderFresh={false} />);
  expect(await screen.findByLabelText("Checking this price is still open")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Agree · ₱65.00" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Disagree" })).toBeNull();
});

it("offers a retry when that read fails", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  const order = discussingOrder(sentDiscussion());
  const retry = jest.fn();
  await renderScreen(
    <ExpressChat order={order} knownName="Lantaw Prints" openNow onBack={jest.fn()} orderFresh={false} orderReadFailed onReadOrder={retry} />,
  );
  expect(await screen.findByText("Could not check this price is still open.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Agree · ₱65.00" })).toBeNull();
});

it("never offers a card GRIDGO has closed, even when the chat read is older", async () => {
  // The order says time ran out; the chat still says the price is out.
  const closed = discussingOrder(sentDiscussion({ status: "timed_out", resolvedAt: new Date().toISOString() }));
  serveDiscussion(discussingOrder(sentDiscussion()));
  await renderScreen(<ExpressChat order={closed} knownName="Lantaw Prints" openNow onBack={jest.fn()} />);
  expect(await screen.findByText("Time ran out on this price. Nothing is charged.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Agree · ₱65.00" })).toBeNull();
  expect(api.respondExpressPriceOffer).not.toHaveBeenCalled();
});

it("keeps the bar to the listed price while the shop has not sent a card", async () => {
  serveDiscussion(discussingOrder(discussion()), { card: false });
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText(/Listed price ₱36\.00/)).toBeTruthy();
  expect(screen.queryByTestId("price-offer-card")).toBeNull();
});

it("says Checking… instead of a time it cannot stand behind when GRIDGO's clock is unknown (a browser)", async () => {
  resetServerClock(0, false);
  serveDiscussion(discussingOrder(sentDiscussion()));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("Checking…")).toBeTruthy();
  expect(screen.getByLabelText("Checking the time left with GRIDGO")).toBeTruthy();
  expect(screen.queryByText(/^\d:\d\d$/)).toBeNull();
  // GRIDGO decides the end: the card stays answerable on its status.
  expect(await screen.findByRole("button", { name: "Agree · ₱65.00" })).toBeTruthy();
});

it("withholds a card the chat heard of before the order read carried it", async () => {
  // The chat already has the card; the last order read is from before it was sent.
  serveDiscussion(discussingOrder(sentDiscussion()));
  const before = discussingOrder(discussion());
  await renderScreen(<ExpressChat order={before} knownName="Lantaw Prints" openNow onBack={jest.fn()} orderFresh />);
  expect(await screen.findByLabelText("Checking this price is still open")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Agree · ₱65.00" })).toBeNull();
});

it("withholds a card whose five minutes are over on GRIDGO's clock until GRIDGO says how it ended", async () => {
  const lapsed = discussingOrder(sentDiscussion({ deadlineAt: new Date(Date.now() - 2000).toISOString() }));
  serveDiscussion(lapsed);
  await renderScreen(<ExpressChat order={lapsed} knownName="Lantaw Prints" openNow onBack={jest.fn()} orderFresh />);
  expect(await screen.findByLabelText("Checking this price is still open")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Disagree" })).toBeNull();
});

it("draws the discussion like P1-R4: plain header, ink Send on a Message composer, no privacy box", async () => {
  serveDiscussion(discussingOrder(sentDiscussion()));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText("NEW PRICE FROM LANTAW PRINTS")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Call Lantaw Prints" })).toBeNull();
  expect(screen.getByPlaceholderText("Message")).toBeTruthy();
  expect(screen.queryByLabelText(/Numbers, wallet numbers and payment QR codes are hidden/)).toBeNull();
});

it("ignores stale discussion and offer messages on a fixed request but leaves chat open", async () => {
  serveDiscussion(discussingOrder(sentDiscussion(), { priceMode: "fixed" }));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByText(/Waiting for them to accept/)).toBeTruthy();
  expect(screen.getByPlaceholderText("Message about your order")).toBeTruthy();
  expect(screen.queryByTestId("price-discussion-bar")).toBeNull();
  expect(screen.queryByTestId("price-offer-total")).toBeNull();
  expect(screen.queryByText(/wants to discuss/)).toBeNull();
});

it("keeps the offer on an explicit discussion order without a big order flag", async () => {
  serveDiscussion(discussingOrder(sentDiscussion(), { priceMode: "discussion" }));
  await renderScreen(<ShopChatScreen />);
  expect(await screen.findByTestId("price-offer-total")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Disagree" })).toBeTruthy();
});
