import { acceptFirstStage, stageStep, stageTitle } from "@/lib/acceptFirst";
import { expressChatFrom, expressMessageFrom, systemLine } from "@/lib/expressChat";
import {
  canAnswer,
  discussionBarLine,
  discussionLapsed,
  isDiscussing,
  loweredCard,
  newerDiscussion,
  noDealSheet,
  offerCard,
  offerOutcomeLine,
  perUnitMinor,
  priceDiscussionOf,
  priceErrorLine,
  priceNoticeNeedsYou,
  priceNoticeStamp,
  samePriceOffered,
} from "@/lib/priceDiscussion";
import { presentNotification } from "@/lib/notificationPresentation";
import { readPriceDiscussion, readPriceOffer } from "@/lib/priceDiscussionPayload";
import { chatNotificationRoute, PRICE_CHAT_NOTIFICATION_TYPES } from "@/lib/push";
import {
  DOCUMENTS,
  PLANS,
  STARTED_LINE,
  choiceOrder,
  discussingOrder,
  discussion,
  loweredChange,
  mapOrder,
  offerLine,
  priceOffer,
  sentDiscussion,
} from "@/test/priceDiscussionFixtures";

const NOW = Date.now();

describe("reading the payload", () => {
  it("reads a discussion and its card, and refuses what it cannot read whole", () => {
    expect(readPriceDiscussion(sentDiscussion())).toMatchObject({ status: "price_sent", offer: { id: "offer_1", totalMinor: 6500 } });
    expect(readPriceDiscussion({ status: "haggling" })).toBeNull();
    expect(readPriceDiscussion(null)).toBeNull();
    expect(readPriceOffer({ id: "x", newPrice: { printingMinor: 5400 } })).toBeNull();
    // An unknown unit count reads as unknown, never as zero pages.
    expect(readPriceDiscussion(discussion({ product: { ...DOCUMENTS, unitCount: 0 } }))?.product?.unitCount).toBeNull();
  });

  it("reads the chat's discussion, the opening line and the card line", () => {
    expect(expressChatFrom({ status: "open", priceDiscussion: sentDiscussion() }).priceDiscussion?.status).toBe("price_sent");
    const started = expressMessageFrom(STARTED_LINE);
    expect(started?.systemEvent).toBe("price_discussion_started");
    expect(systemLine(started as never, "Lantaw Prints")).toBe("Lantaw Prints wants to discuss the price");
    const card = expressMessageFrom(offerLine());
    expect(card?.priceOffer?.newPrice.printingMinor).toBe(5400);
    // A card only rides on its own line.
    expect(expressMessageFrom({ ...offerLine(), systemEvent: "accepted" })?.priceOffer).toBeNull();
  });
});

describe("where the order is", () => {
  it("is discussing while the shop's minute is paused, and says so in the header", () => {
    expect(acceptFirstStage(discussingOrder(), NOW)).toBe("discussing");
    expect(acceptFirstStage(discussingOrder(sentDiscussion()), NOW)).toBe("discussing");
    expect(stageTitle("discussing", { shop: "Lantaw Prints", home: false, method: null })).toBe("Discussing price");
    expect(stageStep("discussing")).toBe("printer");
  });

  it("is choosing after no deal, and on the map for Plans and A3", () => {
    expect(acceptFirstStage(choiceOrder(), NOW)).toBe("discussion_choice");
    expect(acceptFirstStage(choiceOrder("timed_out"), NOW)).toBe("discussion_choice");
    expect(acceptFirstStage(mapOrder(), NOW)).toBe("discussion_map");
  });

  it("reads the order's discussion defensively", () => {
    expect(priceDiscussionOf(discussingOrder())?.status).toBe("discussing");
    expect(isDiscussing(priceDiscussionOf(choiceOrder()))).toBe(false);
  });
});

describe("the bar", () => {
  it("names the listed price in the product's unit until a card is in", () => {
    expect(discussionBarLine(discussion(), DOCUMENTS)).toBe("Listed price ₱36.00 (₱3.00 per page)");
    expect(discussionBarLine(discussion({ product: PLANS, listedPrintingMinor: 7000 }), PLANS)).toBe("Listed price ₱70.00 (₱35.00 per sheet)");
  });

  it("says what a timeout does once the card is in: nearest shop, or the map for Plans and A3", () => {
    expect(discussionBarLine(sentDiscussion(), DOCUMENTS)).toBe("No deal in time? We send it to the nearest shop at your price.");
    expect(discussionBarLine(sentDiscussion(), PLANS)).toBe("No deal in time? You pick another shop on the map.");
  });

  it("rounds a unit price half-up to a centavo, as GRIDGO does", () => {
    expect(perUnitMinor(5001, 12)).toBe(417);
    expect(perUnitMinor(5400, null)).toBeNull();
  });
});

describe("the card (P1-R4)", () => {
  it("draws reason, note, printing old and new, per page, the fee and the new total", () => {
    const card = offerCard(priceOffer(), { shop: "Lantaw Prints", product: DOCUMENTS, showFee: true });
    expect(card).toMatchObject({
      eyebrow: "NEW PRICE FROM LANTAW PRINTS",
      reason: "Heavy ink or photos",
      note: "8 pages are full-page photos",
      printing: { label: "Printing · 12 pages", was: "₱36.00", now: "₱54.00" },
      perUnit: "₱3.00 → ₱4.50 per page",
      fee: { label: "GRIDGO service fee", was: "₱7.50", now: "₱11.00" },
      extras: null,
      delivery: null,
      total: "₱65.00",
      agreeLabel: "Agree · ₱65.00",
    });
  });

  it("says Plans per sheet", () => {
    const offer = priceOffer({ product: PLANS, oldPrice: { printingMinor: 7000, perUnitMinor: 3500, gridgoFeeMinor: 1400 }, newPrice: { printingMinor: 9000, perUnitMinor: 4500, gridgoFeeMinor: 1800 }, totalMinor: 10800 });
    const card = offerCard(offer, { shop: "Lantaw Prints", product: PLANS, showFee: true });
    expect(card.printing?.label).toBe("Printing · 2 sheets");
    expect(card.perUnit).toBe("₱35.00 → ₱45.00 per sheet");
  });

  it("keeps the fee inside Printing when Operations hides it, and shows extras and delivery that are in the total", () => {
    const card = offerCard(priceOffer({ extrasMinor: 300, deliveryFeeMinor: 6000, totalMinor: 12800 }), {
      shop: "Lantaw Prints",
      product: DOCUMENTS,
      showFee: false,
    });
    expect(card.fee).toBeNull();
    expect(card.perUnit).toBeNull();
    expect(card.printing).toMatchObject({ was: "₱43.50", now: "₱65.00" });
    expect(card.extras?.now).toBe("₱3.00");
    expect(card.delivery?.now).toBe("₱60.00");
  });

  // 7AF18935: the reviewed delivery case, ₱54 + ₱11 + ₱89 − ₱7.50 = ₱146.50.
  it("names the discount an offer's total already took, so its rows add up", () => {
    const card = offerCard(priceOffer({ deliveryFeeMinor: 8900, totalMinor: 14650 }), { shop: "Lantaw Prints", product: DOCUMENTS, showFee: true });
    expect([card.printing?.now, card.fee?.now, card.delivery?.now, card.discount?.now, card.total]).toEqual(["₱54.00", "₱11.00", "₱89.00", "−₱7.50", "₱146.50"]);
  });

  it("says an offer's total alone when its parts fall short of it", () => {
    const card = offerCard(priceOffer({ totalMinor: 9000 }), { shop: "Lantaw Prints", product: DOCUMENTS, showFee: true });
    expect([card.printing, card.fee, card.perUnit, card.extras, card.delivery, card.discount]).toEqual([null, null, null, null, null, null]);
    expect(card.total).toBe("₱90.00");
  });

  it("completes a lower price with the order's delivery and the unnamed discount, or says the total alone", () => {
    const change = loweredChange({ newPrintingMinor: 5400, gridgoFeeMinor: 1100, extrasMinor: 0, newTotalMinor: 14650 });
    const card = loweredCard(change as never, true, 8900);
    expect([card.printing?.now, card.fee?.now, card.delivery?.now, card.discount?.now, card.total.now]).toEqual(["₱54.00", "₱11.00", "₱89.00", "−₱7.50", "₱146.50"]);
    // A delivery order whose fare is unknown: no parts that might not add up.
    const unknown = loweredCard(change as never, true, null);
    expect([unknown.printing, unknown.fee, unknown.delivery, unknown.discount]).toEqual([null, null, null, null]);
    expect(unknown.total.now).toBe("₱146.50");
  });

  it("explains a zero-fee lower price's delivery and discount, without a fee row", () => {
    // ₱54 + ₱0 fee + ₱89 − ₱7.50 = ₱135.50 (7AF18935 second review).
    const change = loweredChange({ newPrintingMinor: 5400, gridgoFeeMinor: 0, extrasMinor: 0, newTotalMinor: 13550 });
    const card = loweredCard(change as never, false, 8900);
    expect([card.printing?.now, card.fee, card.delivery?.now, card.discount?.now, card.total.now]).toEqual(["₱54.00", null, "₱89.00", "−₱7.50", "₱135.50"]);
    // Zero fee and nothing else: the total alone, never a lone Printing row repeating it.
    const plain = loweredCard(loweredChange({ newPrintingMinor: 5400, gridgoFeeMinor: 0, extrasMinor: 0, newTotalMinor: 5400 }) as never, false, 0);
    expect([plain.printing, plain.fee, plain.delivery]).toEqual([null, null, null]);
  });

  it("is answered only while it is the discussion's current card", () => {
    expect(canAnswer(sentDiscussion(), "offer_1")).toBe(true);
    expect(canAnswer(sentDiscussion(), "offer_old")).toBe(false);
    expect(canAnswer(sentDiscussion({ status: "timed_out" }), "offer_1")).toBe(false);
    expect(offerOutcomeLine("agreed")).toBe("You agreed to this price.");
    expect(offerOutcomeLine("timed_out")).toBe("Time ran out on this price. Nothing is charged.");
  });

  it("takes the read that is further along", () => {
    expect(newerDiscussion(discussion(), sentDiscussion())?.status).toBe("price_sent");
    expect(newerDiscussion(sentDiscussion({ status: "agreed" }), sentDiscussion())?.status).toBe("agreed");
    expect(newerDiscussion(null, discussion())?.status).toBe("discussing");
  });
});

describe("the no-deal sheet (P1-R5)", () => {
  it("keeps the client's price and hides the shop on the map", () => {
    expect(noDealSheet({ shop: "Lantaw Prints", totalMinor: 4350 })).toEqual({
      title: "No problem. Where should it go?",
      line: "No deal with Lantaw Prints. Your price stays ₱43.50. Nothing is charged.",
      nearest: {
        title: "Send to nearest shop at my price",
        line: "Next open shop near you, same printing price. They get 1 minute to accept.",
      },
      map: {
        title: "Find a shop myself",
        line: "Open the map with sort and filters (price, verified, open now). Lantaw Prints is hidden for this order.",
      },
    });
  });

  it("offers the nearest shop only when GRIDGO does", () => {
    expect(samePriceOffered(choiceOrder().expressOrder)).toBe(true);
    const ask = choiceOrder("disagreed", { askPrice: true });
    (ask.expressOrder?.reroute as { samePriceAvailable?: boolean }).samePriceAvailable = false;
    expect(samePriceOffered(ask.expressOrder)).toBe(false);
  });

  it("says each refusal plainly, and GRIDGO's own words for an unpayable total", () => {
    expect(priceErrorLine("express_fixed_price")).toContain("listed price");
    expect(priceErrorLine("express_price_choice_expired")).toBe("Time ran out, so GRIDGO is moving your order for you.");
    expect(priceErrorLine("express_price_discussion_expired")).toMatch(/^Time ran out on this price/);
    expect(priceErrorLine("express_price_unpayable", "The client total exceeds the limit.")).toBe("The client total exceeds the limit.");
    expect(priceErrorLine("something_new")).toBe("GRIDGO could not do that. Try again.");
    expect(priceErrorLine(null)).toMatch(/connection/);
  });
});

describe("notices", () => {
  it("opens the chat for a discussion start and a sent price; other price notices open the order", () => {
    for (const type of PRICE_CHAT_NOTIFICATION_TYPES) {
      expect(chatNotificationRoute({ type, orderId: "order_1" })).toBe("/order/shop-chat?orderId=order_1");
    }
    expect(chatNotificationRoute({ type: "express_price_timed_out", orderId: "order_1" })).toBeNull();
  });
});

describe("the clock (review of #519)", () => {
  it("ends nothing on the phone's own clock when GRIDGO's time is unknown", () => {
    const past = sentDiscussion({ deadlineAt: new Date(NOW - 1000).toISOString() });
    expect(discussionLapsed(past, NOW, true)).toBe(true);
    expect(discussionLapsed(past, NOW, false)).toBe(false);
    expect(discussionLapsed(sentDiscussion(), NOW, true)).toBe(false);
  });
});

describe("price notices in Alerts (review of #519)", () => {
  it("stamp where the price stands, never the pickup counter, and wait on the client while it decides", () => {
    const view = presentNotification({
      id: "n1",
      userId: "client_1",
      read: false,
      at: new Date(NOW).toISOString(),
      title: "The shop sent a new price",
      body: "Open the Express chat to agree or disagree.",
      type: "express_price_offer_sent",
      orderId: "order_1",
      orderState: "supplier_assigned",
      fulfillmentMode: "pickup",
    } as never);
    expect(view.stamp).toBe("NEW PRICE TO DECIDE");
    expect(view.lane).toBe("need_you");
    expect(priceNoticeStamp("express_price_discussion_started")).toBe("DISCUSSING PRICE");
    // Once the order is paying, the card no longer waits on the client.
    expect(priceNoticeNeedsYou("express_price_offer_sent", "awaiting_initial_payment")).toBe(false);
    expect(priceNoticeStamp("order_ready_for_pickup")).toBeNull();
  });
});
