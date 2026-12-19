import { ApiError, type ExpressKnock, type Order } from "@/lib/api";
import {
  KNOCK_LIMIT_LINE,
  KNOCK_NOT_POSSIBLE,
  KNOCK_OFFLINE,
  knockAgainLine,
  knockButtonLine,
  knockButtonSubline,
  knockDeclinedTitle,
  knockExpiredTitle,
  isKnockOrder,
  knockFailure,
  knockOrderMoveLine,
  knockJobLine,
  knockOffer,
  knockOpensWords,
  knockOrderEnded,
  knockOrderEndedFrom,
  knockView,
  knockWaitingLine,
} from "@/lib/knock";
import { unavailableWords } from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

const NOW = Date.parse("2026-12-13T02:00:00.000Z"); // Sun 10:00 AM in Davao
const MON_8AM = "2026-12-14T00:00:00.000Z";
const minutes = (n: number) => new Date(NOW + n * 60_000).toISOString();

const closed = printerCard({
  supplierId: "dara",
  name: "Dara Blueprint",
  selectable: false,
  isOpenNow: false,
  expressAvailable: false,
  unavailableReason: "closed_now",
  nextOpeningAt: MON_8AM,
  knock: { canKnock: true, reason: null, id: null, status: null, expiresAt: null, nextKnockAt: null, knocksLeftToday: 3 },
});

const waiting: ExpressKnock = {
  id: "knk_1",
  supplierId: "dara",
  shopName: "Dara Blueprint",
  status: "waiting",
  job: { productType: "plans", fulfillmentMode: "pickup", items: [{ paper: "a1", colour: "bw", planType: "whiteprint", quantity: 2 }] },
  distanceMeters: 8200,
  createdAt: minutes(-1.5),
  expiresAt: minutes(13.5),
  answeredAt: null,
};

describe("knockOffer", () => {
  it("is offered only on a closed card the server sent knock facts for", () => {
    expect(knockOffer(closed)).not.toBeNull();
    // An older server, or Knock switched off: no knock facts, no Knock.
    expect(knockOffer({ ...closed, knock: undefined })).toBeNull();
    // Greyed for another reason, or open: never.
    expect(knockOffer({ ...closed, unavailableReason: "express_off" })).toBeNull();
    expect(knockOffer({ ...closed, expressAvailable: true })).toBeNull();
  });
});

describe("knockView", () => {
  const offer = knockOffer(closed);
  it("reads ready, waiting, expired, the answers, soon and the limit", () => {
    expect(knockView(offer, null, NOW)).toEqual({ kind: "ready" });
    // The map's own word: Night knocks off, a hold or an open shop hides Knock.
    expect(knockView({ ...offer, canKnock: false, reason: "night_knocks_off" }, null, NOW)).toBeNull();
    // The flag wins over a cooldown or daily limit that the reason still reports.
    expect(knockView({ ...offer, canKnock: false, reason: "knock_too_soon", nightKnocksOff: true, nextKnockAt: minutes(4) }, null, NOW)).toBeNull();
    expect(knockView({ ...offer, canKnock: false, reason: "knock_daily_limit", nightKnocksOff: true, knocksLeftToday: 0 }, null, NOW)).toBeNull();
    expect(knockView({ ...offer, canKnock: false, reason: "knock_too_soon", nextKnockAt: minutes(4) }, null, NOW)).toEqual({ kind: "soon" });
    expect(knockView({ ...offer, canKnock: false, reason: "knock_daily_limit", knocksLeftToday: 0 }, null, NOW)).toEqual({ kind: "limit" });
    const record = { knock: waiting, nextKnockAt: minutes(13.5), knocksLeftToday: 2 };
    expect(knockView(offer, record, NOW)).toEqual({ kind: "waiting", knock: waiting });
    // Past expiresAt it is expired at once, as the server reads it.
    // Its wait to knock again is over by then too, so Knock comes back under the answer.
    expect(knockView(offer, record, NOW + 15 * 60_000)).toEqual({ kind: "expired", knockAgain: true });
    expect(knockView(offer, { ...record, knock: { ...waiting, status: "declined" } }, NOW)).toEqual({ kind: "declined", knockAgain: false });
    expect(knockView(offer, { ...record, knock: { ...waiting, status: "accepted", orderId: "ord_1" } }, NOW)).toEqual({ kind: "accepted", orderId: "ord_1", fromCard: false });
    expect(knockView(offer, { knock: null, nextKnockAt: minutes(5), knocksLeftToday: 2 }, NOW)).toEqual({ kind: "soon" });
    expect(knockView(offer, { knock: null, nextKnockAt: minutes(-1), knocksLeftToday: 2 }, NOW)).toEqual({ kind: "ready" });
    expect(knockView(offer, { knock: null, nextKnockAt: null, knocksLeftToday: 0 }, NOW)).toEqual({ kind: "limit" });
  });

  it("offers the request for a yes only the card knows about, and lets an old yes step aside", () => {
    const yes = { canKnock: false, reason: "knock_too_soon", id: "knk_9", status: "accepted" as const, orderId: "ord_9", expiresAt: minutes(5), nextKnockAt: minutes(5), knocksLeftToday: 2 };
    expect(knockView(yes, null, NOW)).toEqual({ kind: "accepted", orderId: "ord_9", fromCard: true });
    // Fifteen minutes after the knock's own end, the card is back to its limits.
    expect(knockView({ ...yes, expiresAt: minutes(-16), nextKnockAt: minutes(-16) }, null, NOW)).toEqual({ kind: "ready" });
  });

  it("reads the card's own waiting knock when the phone sent none", () => {
    const view = knockView({ canKnock: false, reason: "knock_too_soon", id: "knk_9", status: "waiting", expiresAt: minutes(12) }, null, NOW);
    expect(view?.kind).toBe("waiting");
    if (view?.kind === "waiting") expect(knockWaitingLine(view.knock, NOW)).toBe("Waiting · 12 min left");
  });

  it("lets a day-old answer step aside for Knock", () => {
    const expiredLongAgo = { canKnock: true, reason: null, id: "knk_2", status: "expired", expiresAt: minutes(-40), knocksLeftToday: 2 };
    expect(knockView(expiredLongAgo, null, NOW)).toEqual({ kind: "ready" });
    expect(knockView({ ...expiredLongAgo, expiresAt: minutes(-5) }, null, NOW)).toEqual({ kind: "expired", knockAgain: true });
  });

  it("offers Knock under an answer as soon as GRIDGO would take another, not a fixed 15 minutes later (QA N1)", () => {
    const declined = { ...waiting, status: "declined", answeredAt: minutes(-0.5) };
    // A one-minute wait setting: still waiting to knock again, then free.
    const record = { knock: declined, nextKnockAt: minutes(0.5), knocksLeftToday: 2 };
    expect(knockView(offer, record, NOW)).toEqual({ kind: "declined", knockAgain: false });
    expect(knockView(offer, record, NOW + 60_000)).toEqual({ kind: "declined", knockAgain: true });
    // No knocks left today: the answer stays without Knock.
    expect(knockView(offer, { ...record, nextKnockAt: null, knocksLeftToday: 0 }, NOW)).toEqual({ kind: "declined", knockAgain: false });
    // The card's own expiry, its wait already over.
    const expired = { canKnock: false, reason: "knock_too_soon", id: "knk_3", status: "expired", expiresAt: minutes(-2), nextKnockAt: minutes(-1), knocksLeftToday: 2 };
    expect(knockView(expired, null, NOW)).toEqual({ kind: "expired", knockAgain: true });
    expect(knockView({ ...expired, nextKnockAt: minutes(3) }, null, NOW)).toEqual({ kind: "expired", knockAgain: false });
  });

  it("does not offer a yes this phone already opened to a new draft for that shop (QA N2)", () => {
    const yes = { canKnock: true, reason: null, id: "knk_9", status: "accepted" as const, orderId: "ord_9", expiresAt: minutes(5), nextKnockAt: null, knocksLeftToday: 2 };
    expect(knockView(yes, null, NOW, { ord_9: true })).toEqual({ kind: "ready" });
    expect(knockView({ ...yes, canKnock: false, reason: "knock_daily_limit", knocksLeftToday: 0 }, null, NOW, { ord_9: true })).toEqual({ kind: "limit" });
    // Another order opened says nothing about this one.
    expect(knockView(yes, null, NOW, { ord_1: true })).toEqual({ kind: "accepted", orderId: "ord_9", fromCard: true });
    // The yes this phone is opening right now still says so.
    expect(knockView(yes, { knock: { ...waiting, status: "accepted", orderId: "ord_9" }, nextKnockAt: null, knocksLeftToday: 2 }, NOW, { ord_9: true })).toEqual({
      kind: "accepted",
      orderId: "ord_9",
      fromCard: false,
    });
  });

  describe("a yes whose order is over (switch-on test, finding F2)", () => {
    // The map's card after the yes: the wait to knock again is over, so GRIDGO would take a knock.
    const yes = { canKnock: true, reason: null, id: "knk_9", status: "accepted" as const, orderId: "ord_9", expiresAt: minutes(-5), nextKnockAt: null, knocksLeftToday: 2 };
    const accepted = { knock: { ...waiting, id: "knk_9", status: "accepted", orderId: "ord_9" }, nextKnockAt: null, knocksLeftToday: 2 };
    const knockOrder = (change: Partial<Order> & { payBy?: string }): Parameters<typeof knockOrderEnded>[0] => ({
      state: change.state ?? "awaiting_initial_payment",
      fulfillmentMode: "pickup",
      payments: change.payments,
      expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy: change.payBy ?? minutes(3), fromKnock: true, events: [] } as unknown as Order["expressOrder"],
    });

    it("keeps offering the request while the order is alive", () => {
      expect(knockOrderEnded(knockOrder({}), false, NOW)).toBe(false);
      expect(knockOrderEnded(null, false, NOW)).toBe(false);
      expect(knockView(yes, null, NOW, {}, {})).toEqual({ kind: "accepted", orderId: "ord_9", fromCard: true });
      expect(knockView(yes, accepted, NOW, {}, {})).toEqual({ kind: "accepted", orderId: "ord_9", fromCard: false });
    });

    it("offers Knock again once the order was cancelled", () => {
      expect(knockOrderEnded(knockOrder({ state: "cancelled" }), false, NOW)).toBe(true);
      // Only the inbox has seen it: a row's live order state.
      expect(knockOrderEnded(null, true, NOW)).toBe(true);
      expect(knockView(yes, null, NOW, {}, { ord_9: true })).toEqual({ kind: "ready" });
      expect(knockView(yes, accepted, NOW, {}, { ord_9: true })).toEqual({ kind: "ready" });
      // Another order over says nothing about this one.
      expect(knockView(yes, null, NOW, {}, { ord_1: true })).toEqual({ kind: "accepted", orderId: "ord_9", fromCard: true });
    });

    it("offers Knock again once the time to pay ran out with nothing sent", () => {
      expect(knockOrderEnded(knockOrder({ payBy: minutes(-1) }), false, NOW)).toBe(true);
      // A payment sent before the window closed keeps the order.
      expect(
        knockOrderEnded(knockOrder({ payBy: minutes(-1), payments: { initial: { status: "submitted" } } as unknown as Order["payments"] }), false, NOW),
      ).toBe(false);
      expect(knockView(yes, null, NOW, {}, { ord_9: true })).toEqual({ kind: "ready" });
    });

    it("falls back to the card's own limits, not a bare Knock", () => {
      const tooSoon = { ...yes, canKnock: false, reason: "knock_too_soon", nextKnockAt: minutes(4) };
      expect(knockView(tooSoon, null, NOW, {}, { ord_9: true })).toEqual({ kind: "soon" });
      const used = { ...yes, canKnock: false, reason: "knock_daily_limit", knocksLeftToday: 0 };
      expect(knockView(used, null, NOW, {}, { ord_9: true })).toEqual({ kind: "limit" });
    });

    describe("from what the phone holds", () => {
      const row = (change: Partial<Order> & { payBy?: string }) => ({ id: "ord_9", ...knockOrder(change) }) as unknown as Order;
      const unpaidPastPayBy = row({ payBy: minutes(-1) });
      const fresh = (orders: Order[]) => ({ owner: 1, orders, stale: false });

      it("reads a fresh orders list as before", () => {
        expect(knockOrderEndedFrom("ord_9", fresh([unpaidPastPayBy]), 1, [], NOW)).toBe(true);
        expect(knockOrderEndedFrom("ord_9", fresh([row({})]), 1, [], NOW)).toBe(false);
        expect(knockOrderEndedFrom(null, fresh([row({ state: "cancelled" })]), 1, [], NOW)).toBe(false);
      });

      it("never runs the pay-window check on a stale row: it may have been paid since", () => {
        expect(knockOrderEndedFrom("ord_9", { owner: 1, orders: [unpaidPastPayBy], stale: true }, 1, [], NOW)).toBe(false);
      });

      it("still reads a stale cancelled row as over", () => {
        expect(knockOrderEndedFrom("ord_9", { owner: 1, orders: [row({ state: "cancelled" })], stale: true }, 1, [], NOW)).toBe(true);
      });

      it("ignores another account's snapshot", () => {
        expect(knockOrderEndedFrom("ord_9", { owner: 0, orders: [row({ state: "cancelled" })], stale: false }, 1, [], NOW)).toBe(false);
        expect(knockOrderEndedFrom("ord_9", { owner: 0, orders: [unpaidPastPayBy], stale: false }, 1, [], NOW)).toBe(false);
      });

      it("reads an inbox row whose live order state is cancelled", () => {
        const empty = { owner: 1, orders: null, stale: false };
        expect(knockOrderEndedFrom("ord_9", empty, 1, [{ orderId: "ord_9", orderState: "cancelled" }], NOW)).toBe(true);
        expect(knockOrderEndedFrom("ord_9", empty, 1, [{ orderId: "ord_1", orderState: "cancelled" }], NOW)).toBe(false);
        expect(knockOrderEndedFrom("ord_9", empty, 1, [{ orderId: "ord_9", orderState: "awaiting_initial_payment" }], NOW)).toBe(false);
      });
    });

    it("leaves a no as it was", () => {
      const declined = { knock: { ...waiting, status: "declined" }, nextKnockAt: minutes(5), knocksLeftToday: 2 };
      expect(knockView(offer, declined, NOW, {}, { ord_9: true })).toEqual({ kind: "declined", knockAgain: false });
      expect(knockView(offer, declined, NOW)).toEqual({ kind: "declined", knockAgain: false });
    });
  });

  it("offers no Knock on a shop whose app cannot answer one, before any limit (gridgo-api#646)", () => {
    expect(knockView({ ...offer, canKnock: false, reason: "shop_app_outdated" }, null, NOW)).toBeNull();
    expect(knockView({ ...offer, canKnock: false, reason: "shop_app_outdated", knocksLeftToday: 0 }, null, NOW)).toBeNull();
    expect(knockView({ ...offer, canKnock: false, reason: "shop_app_outdated", nextKnockAt: minutes(4) }, { knock: null, nextKnockAt: minutes(4), knocksLeftToday: 2 }, NOW)).toBeNull();
  });

  it("is none without an offer or a knock", () => {
    expect(knockView(null, null, NOW)).toBeNull();
  });
});

describe("copy", () => {
  it("says screen 1, screen 2 and the answers", () => {
    expect(knockButtonLine(closed)).toBe("Knock: ask Dara Blueprint to take it");
    expect(knockButtonSubline(closed)).toBe("Dara Blueprint gets one alert about your job");
    expect(knockJobLine(waiting)).toBe("2 sheets A1 Whiteprint · pick up. We'll tell you as soon as they answer.");
    expect(knockWaitingLine(waiting, NOW)).toBe("Waiting 2 of 15 min");
    expect(knockAgainLine(closed, { nextKnockAt: minutes(12.5), knocksLeftToday: 2 }, NOW)).toBe(
      "You can knock Dara Blueprint again in 13 min. 2 knocks left today.",
    );
    expect(knockAgainLine(closed, { nextKnockAt: null, knocksLeftToday: 1 }, NOW)).toBe("1 knock left today.");
    expect(knockAgainLine(closed, { nextKnockAt: null, knocksLeftToday: 0 }, NOW)).toBe(KNOCK_LIMIT_LINE);
    expect(knockDeclinedTitle(closed)).toBe("Dara Blueprint can't take it today");
    expect(knockExpiredTitle(closed)).toBe("Dara Blueprint didn't answer in time");
  });

  it("says documents in the shop alert's words", () => {
    const docs = { job: { productType: "documents", fulfillmentMode: "delivery", items: [{ paper: "a4", colour: "bw", quantity: 12 }] } };
    expect(knockJobLine(docs)).toBe("12 pages A4 B&W · delivery. We'll tell you as soon as they answer.");
  });

  it("names a home printer without a name", () => {
    const home = { ...closed, printerType: "home", name: "Brgy. Buhangin" };
    expect(knockButtonLine(home)).toBe("Knock: ask the printer to take it");
    expect(knockButtonSubline(home)).toBe("The printer gets one alert about your job");
  });

  it("says when a closed card opens (CEO answer Q4) and never without a time", () => {
    const now = new Date(NOW);
    expect(knockOpensWords(closed, now)).toBe("Opens Mon 8:00 AM");
    expect(unavailableWords(closed, null, now)).toBe("Closed today · Opens Mon 8:00 AM");
    expect(knockOpensWords({ ...closed, nextOpeningAt: null }, now)).toBeNull();
    // Today's card, with no opening time, is unchanged.
    expect(unavailableWords({ ...closed, nextOpeningAt: null }, null, now)).toBe("Closed now");
  });
});

describe("knockFailure", () => {
  it("offline is a retry line", () => {
    expect(knockFailure(new TypeError("Network request failed"))).toMatchObject({ line: KNOCK_OFFLINE, retry: true, hide: false });
  });
  it("too soon and the daily limit carry the limits, with no line", () => {
    const failure = knockFailure(new ApiError(409, { error: "knock_daily_limit", nextKnockAt: MON_8AM, knocksLeftToday: 0 }));
    expect(failure).toMatchObject({ line: null, limits: { nextKnockAt: MON_8AM, knocksLeftToday: 0 } });
  });
  it("a shop that cannot be knocked hides Knock and reads the map again", () => {
    expect(knockFailure(new ApiError(409, { error: "night_knocks_off" }))).toMatchObject({ line: KNOCK_NOT_POSSIBLE, hide: true, reloadMap: true });
    expect(knockFailure(new ApiError(409, { error: "shop_open" }))).toMatchObject({ hide: true, reloadMap: true });
  });
  it("a shop whose app cannot answer a knock hides Knock quietly (gridgo-api#646)", () => {
    expect(knockFailure(new ApiError(409, { error: "shop_app_outdated" }))).toEqual({ line: null, hide: true, reloadMap: true, limits: null, retry: false });
  });
  // Redmi check, 19 Dec 2026: a PNG on a Documents order read "This shop can't be knocked right now".
  it("a file type the shop's listing does not take is named, with what to add instead", () => {
    const refusal = new ApiError(409, { error: "artwork_file_format_not_accepted", message: "Choose an artwork file type accepted by this listing.", fileId: "file_1", field: "artwork" });
    const files = [{ fileId: "file_1", detectedContentType: "image/png" }];
    expect(knockFailure(refusal, { product: "documents", files })).toEqual({
      line: "This shop doesn't take PNG files. Add a PDF or a Word file instead, or try another shop.",
      hide: true, reloadMap: false, limits: null, retry: false,
    });
    expect(knockFailure(refusal, { product: "plans", files }).line).toBe("This shop doesn't take PNG files. Add a PDF instead, or try another shop.");
    // Without the order's files the type is not guessed.
    expect(knockFailure(refusal).line).toBe("This shop doesn't take that type of file. Add a PDF, a Word file or a photo instead, or try another shop.");
  });
  it("every other refusal keeps its own words", () => {
    expect(knockFailure(new ApiError(409, { error: "express_listing_unavailable" }), { product: "documents", files: [] }).line).toBe(KNOCK_NOT_POSSIBLE);
  });
  it("a server error is a retry line", () => {
    expect(knockFailure(new ApiError(503, { error: "unavailable" }))).toMatchObject({ retry: true, hide: false });
  });
});

describe("knocked orders", () => {
  it("reads fromKnock and words the wait without a reroute", () => {
    expect(isKnockOrder({ expressOrder: { fromKnock: true } } as never)).toBe(true);
    expect(isKnockOrder({ expressOrder: {} } as never)).toBe(false);
    expect(isKnockOrder(null)).toBe(false);
    expect(knockOrderMoveLine("1 minute")).toBe("No answer in 1 minute, or they say no? Try another shop or order the regular way.");
    expect(knockOrderMoveLine(null)).not.toMatch(/next nearest/);
  });
});
