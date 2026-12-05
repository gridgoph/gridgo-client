import { acceptFirstStage } from "@/lib/acceptFirst";
import { askErrorLine, askNoDealLine, awaitingPrices, isAskPriceOrder } from "@/lib/askPrice";
import { discussionBarLine, noDealInTimeLine, noDealSheet, offerCard } from "@/lib/priceDiscussion";
import { askFootLine, isAskPrice, isExpressUnavailable, printerPins } from "@/lib/printerMap";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { DOCUMENTS, discussion, priceOffer, sentDiscussion } from "@/test/priceDiscussionFixtures";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-api#530 (B5D1C667, EFF9504F): an approved, open shop with no live rate is asked, never priced.
const askPin = (overrides = {}) =>
  printerCard({ supplierId: "ask_1", name: "Bajada Copy Centre", catalogItemIds: [], askPrice: true, expressAvailable: false, selectable: false, quote: null, ...overrides });

describe("the map", () => {
  it("draws an Ask price pin as Ask this shop, with no price, and never as greyed", () => {
    const card = askPin();
    expect(isAskPrice(card)).toBe(true);
    expect(isExpressUnavailable(card)).toBe(false);
    const [pin] = printerPins([card], { selectedId: null, areas: {}, minimumMinor: null });
    expect(pin).toMatchObject({ id: "ask_1", label: "Ask this shop", open: true });
    expect(pin.unavailable).toBeUndefined();
    expect(pin.title).not.toMatch(/₱/);
  });

  it("says a closed Ask price shop is closed", () => {
    const [pin] = printerPins([askPin({ isOpenNow: false, openStatus: "closed" })], { selectedId: null, areas: {}, minimumMinor: null });
    expect(pin).toMatchObject({ label: "Closed", open: false });
  });

  it("keeps a shop GRIDGO greys as greyed", () => {
    expect(isExpressUnavailable(printerCard({ expressAvailable: false, unavailableReason: "express_off" }))).toBe(true);
  });

  it("says how many shops can be asked when none has a price", () => {
    expect(askFootLine(1)).toBe("1 shop prints this but has no price yet. Tap its pin to ask it.");
    expect(askFootLine(3)).toBe("3 shops print this but have no price yet. Tap a pin to ask one.");
  });
});

describe("the order", () => {
  const asked = () =>
    acceptFirstOrder({ totalMinor: null } as never, {
      askPrice: true,
      acceptBy: new Date(Date.now() + 60_000).toISOString(),
      priceDiscussion: { ...discussion({ listedPrintingMinor: null }), status: "awaiting_prices", source: "ask_price" } as never,
    });

  it("waits on GRIDGO's minute while the shop sets its prices", () => {
    const order = asked();
    expect(isAskPriceOrder(order)).toBe(true);
    expect(awaitingPrices(order)).toBe(true);
    expect(acceptFirstStage(order, Date.now(), true)).toBe("waiting");
  });

  it("is an Ask price by its discussion's source too", () => {
    expect(isAskPriceOrder(acceptFirstOrder({}, { priceDiscussion: sentDiscussion({ source: "ask_price" }) }))).toBe(true);
    expect(isAskPriceOrder(acceptFirstOrder())).toBe(false);
  });

  it("draws the shop's first price as the price, not a new one", () => {
    const card = offerCard(priceOffer({ source: "ask_price", oldPrice: null, reason: null, note: null }), { shop: "Bajada Copy Centre", product: DOCUMENTS, showFee: true });
    expect(card.heading).toBe("Price from Bajada Copy Centre");
    expect(card.eyebrow).toBe("PRICE FROM BAJADA COPY CENTRE");
    expect(card.totalLabel).toBe("Total");
    expect(card.printing.was).toBeNull();
    const usual = offerCard(priceOffer(), { shop: "Lantaw Prints", product: DOCUMENTS, showFee: true });
    expect([usual.heading, usual.totalLabel]).toEqual(["New price from Lantaw Prints", "New total"]);
  });

  it("never promises the nearest shop at a price that never existed", () => {
    expect(noDealInTimeLine(DOCUMENTS, true)).toBe("No deal in time? You pick another shop on the map.");
    expect(discussionBarLine(sentDiscussion({ source: "ask_price" }), DOCUMENTS)).toBe("No deal in time? You pick another shop on the map.");
    expect(discussionBarLine(sentDiscussion(), DOCUMENTS)).toBe("No deal in time? We send it to the nearest shop at your price.");
  });

  it("says why no price came", () => {
    expect(askNoDealLine("Bajada", "declined")).toBe("Bajada said not now. Nothing is charged.");
    expect(askNoDealLine("Bajada", "timed_out")).toBe("Bajada did not send prices in time. Nothing is charged.");
    expect(askNoDealLine("Bajada", null)).toBe("Bajada could not give you a price now. Nothing is charged.");
    const sheet = noDealSheet({ shop: "Bajada", totalMinor: null, askLine: askNoDealLine("Bajada", "declined") });
    expect([sheet.title, sheet.line]).toEqual(["Where should it go?", "Bajada said not now. Nothing is charged."]);
  });

  it("refreshes a stale pin in plain words", () => {
    expect(askErrorLine("express_ask_price_unavailable")).toMatch(/can't be asked right now/);
    expect(askErrorLine(null)).toMatch(/connection/);
  });
});
