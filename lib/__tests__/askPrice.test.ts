import { acceptFirstStage } from "@/lib/acceptFirst";
import { askedPinCard, askErrorLine, askNoDealLine, askNoDealReason, askNoDealTitle, awaitingPrices, isAskPriceOrder } from "@/lib/askPrice";
import { discussionBarLine, noDealInTimeLine, noDealSheet, offerCard } from "@/lib/priceDiscussion";
import { applyFilters, askFootLine, askMoreLine, isAskPrice, isExpressUnavailable, NO_FILTERS, printerPins } from "@/lib/printerMap";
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
    // Short and flagged, so the map draws it smaller and under the priced pins.
    expect(pin).toMatchObject({ id: "ask_1", label: "Ask price", open: true, ask: true });
    expect(pin.unavailable).toBeUndefined();
    expect(pin.title).not.toMatch(/₱/);
  });

  it("says a closed Ask price shop is closed", () => {
    const [pin] = printerPins([askPin({ isOpenNow: false, openStatus: "closed" })], { selectedId: null, areas: {}, minimumMinor: null });
    expect(pin).toMatchObject({ label: "Closed", open: false });
  });

  it("narrows Ask pins with the map's filters; a price range hides them, having no price", () => {
    const unverified = askPin({ supplierId: "ask_2", verificationLevel: "starter" });
    expect(applyFilters([askPin(), unverified], { ...NO_FILTERS, verified: true }).map((card) => card.supplierId)).toEqual(["ask_1"]);
    expect(applyFilters([askPin()], { ...NO_FILTERS, maxMinor: 5000 })).toEqual([]);
    // Open now reads the pin's own open state, never its not-for-instant-checkout flag.
    expect(applyFilters([askPin(), askPin({ supplierId: "ask_3", isOpenNow: false, openStatus: "closed" })], { ...NO_FILTERS, openNow: true }).map((card) => card.supplierId)).toEqual(["ask_1"]);
  });

  it("keeps a shop GRIDGO greys as greyed", () => {
    expect(isExpressUnavailable(printerCard({ expressAvailable: false, unavailableReason: "express_off" }))).toBe(true);
  });

  it("says how many shops can be asked when none has a price", () => {
    expect(askFootLine(1)).toBe("1 shop prints this but has no price yet. Tap its pin to ask it.");
    expect(askFootLine(3)).toBe("3 shops print this but have no price yet. Tap a pin to ask one.");
    expect(askMoreLine(0)).toBeNull();
    expect(askMoreLine(1)).toBe("+1 shop you can ask for a price");
    expect(askMoreLine(3)).toBe("+3 shops you can ask for a price");
  });

  it("draws the asked shop as the chosen shop, with the agreed total once agreed", () => {
    const pinOf = (order: Parameters<typeof askedPinCard>[1]) =>
      printerPins([askedPinCard(askPin(), order)], { selectedId: "ask_1", areas: {}, minimumMinor: null })[0];
    const waiting = acceptFirstOrder({}, { askPrice: true, priceDiscussion: { status: "awaiting_prices", source: "ask_price", offer: null } as never });
    expect(pinOf(waiting)).toMatchObject({ label: "", selected: true });
    expect(pinOf(waiting).ask).toBeUndefined();
    const agreed = acceptFirstOrder({}, { askPrice: true, priceDiscussion: sentDiscussion({ status: "agreed", source: "ask_price", offer: priceOffer({ totalMinor: 1700 }) }) });
    expect(pinOf(agreed).label).toBe("₱17");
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
    // A later attempt (picked on a price discussion's map) waits the same way.
    const second = { ...order, expressOrder: { ...order.expressOrder, request: { requestId: "r", attempt: 2, previousOrderId: "o", nextOrderId: null, shopInRound: 2, shopsPerRound: 3 } } } as never;
    expect(acceptFirstStage(second, Date.now(), true)).toBe("waiting");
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
    expect(card.printing?.was).toBeNull();
    // No rate: the offer's rate leaves out GRIDGO's fee, so it would disagree with the total.
    expect(card.perUnit).toBeNull();
    const usual = offerCard(priceOffer(), { shop: "Lantaw Prints", product: DOCUMENTS, showFee: true });
    expect([usual.heading, usual.totalLabel]).toEqual(["New price from Lantaw Prints", "New total"]);
  });

  it("never promises the nearest shop at a price that never existed", () => {
    expect(noDealInTimeLine(DOCUMENTS, true)).toBe("No deal in time? You pick another shop on the map.");
    expect(discussionBarLine(sentDiscussion({ source: "ask_price" }), DOCUMENTS)).toBe("No deal in time? You pick another shop on the map.");
    expect(discussionBarLine(sentDiscussion(), DOCUMENTS)).toBe("No deal in time? We send it to the nearest shop at your price.");
  });

  it("says why there was no deal, reading the ending and the price together", () => {
    const priced = priceOffer({ source: "ask_price", oldPrice: null });
    expect(askNoDealLine("Bajada", { status: "declined", offer: null })).toBe("Bajada said not now. Nothing is charged.");
    // The shop's minute ran out with no prices…
    expect(askNoDealLine("Bajada", { status: "timed_out", offer: null })).toBe("Bajada did not send prices in time. Nothing is charged.");
    // …versus the client's own window running out on a price the shop did send.
    expect(askNoDealLine("Bajada", { status: "timed_out", offer: priced })).toBe("Time ran out on Bajada's price. Nothing is charged.");
    expect(askNoDealLine("Bajada", { status: "disagreed", offer: priced })).toBe("You said no to Bajada's price. Nothing is charged.");
    expect(askNoDealLine("Bajada", null)).toBe("Bajada could not give you a price now. Nothing is charged.");
    expect(askNoDealTitle("Bajada", { offer: null })).toBe("No price from Bajada");
    expect(askNoDealTitle("Bajada", { offer: priced })).toBe("No deal with Bajada");
    // The sheet leads with the reason.
    const sheet = noDealSheet({ shop: "Bajada", totalMinor: null, askReason: askNoDealReason("Bajada", { status: "declined", offer: null }) });
    expect([sheet.title, sheet.line]).toEqual(["Bajada said not now", "Pick another shop. Nothing is charged."]);
  });

  it("says each refusal plainly, including an approval Express cannot collect yet", () => {
    expect(askErrorLine("express_ask_price_unavailable")).toMatch(/can't be asked right now/);
    expect(askErrorLine("approval_proof_required")).toBe(
      "This order needs an approval that Express can't collect yet. Choose a shop with a price, or order the regular way.",
    );
    expect(askErrorLine(null)).toMatch(/connection/);
  });
});
