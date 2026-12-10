import { ApiError, type ExpressPriceChange, type Order } from "@/lib/api";
import { expressMessageFrom, systemLine } from "@/lib/expressChat";
import { alreadyPaidLine, heldAmountMinor, payStartFailure, priceChangedLine, startedAmountMinor } from "@/lib/expressPayStart";
import {
  latestLowered,
  loweredCard,
  loweredTotalLine,
  newestPriceChanges,
  offerOutcomeLine,
  offerReplacedBy,
  priceChangesOf,
  priceDiscussionOf,
  priceNoticeStamp,
} from "@/lib/priceDiscussion";
import { readPriceChanges, readPriceDiscussion } from "@/lib/priceDiscussionPayload";
import { presentNotification } from "@/lib/notificationPresentation";

// gridgo-api#570, `docs/EXPRESS_API.md#lowering-the-price`: the rows as the server writes them.
const RAISED = {
  id: "offer_1",
  at: "2026-12-03T00:02:00.000Z",
  direction: "raised",
  oldPrintingMinor: 3600,
  newPrintingMinor: 5001,
  perUnitMinor: 417,
  gridgoFeeMinor: 1049,
  extrasMinor: 0,
  oldTotalMinor: 4350,
  newTotalMinor: 6050,
  reason: "heavy_ink_or_photos",
  note: null,
  changedBy: { role: "supplier", firstName: "Ana", shop: "Sample Print Hub" },
  approvedBy: { role: "client" },
};
const LOWERED = {
  id: "msg_lower_1",
  at: "2026-12-03T00:03:00.000Z",
  direction: "lowered",
  oldPrintingMinor: 5001,
  newPrintingMinor: 2400,
  perUnitMinor: 200,
  gridgoFeeMinor: 500,
  extrasMinor: 0,
  oldTotalMinor: 6050,
  newTotalMinor: 2900,
  reason: null,
  note: null,
  changedBy: { role: "supplier", firstName: "Ana", shop: "Sample Print Hub" },
  approvedBy: null,
};
const LOWERED_AGAIN = { ...LOWERED, id: "msg_lower_2", at: "2026-12-03T00:04:00.000Z", oldPrintingMinor: 2400, newPrintingMinor: 2000, oldTotalMinor: 2900, newTotalMinor: 2500 };

const changes = (rows: unknown[]) => readPriceChanges(rows);
const order = (express: Record<string, unknown>) => ({ expressOrder: express }) as unknown as Pick<Order, "expressOrder">;

describe("reading a lower price", () => {
  it("reads the lowered status and the discussion's price history", () => {
    const discussion = readPriceDiscussion({ status: "lowered", startedAt: null, deadlineAt: null, listedPrintingMinor: 3600, priceChanges: [LOWERED] });
    expect(discussion?.status).toBe("lowered");
    expect(discussion?.priceChanges?.[0]).toMatchObject({ id: "msg_lower_1", direction: "lowered", newTotalMinor: 2900 });
  });

  it("leaves out a row it cannot read whole, and keeps order", () => {
    expect(changes([RAISED, { id: "bad" }, LOWERED, null]).map((row) => row.id)).toEqual(["offer_1", "msg_lower_1"]);
  });

  it("prefers the order's own history, else the discussion's", () => {
    expect(priceChangesOf(order({ priceChanges: [LOWERED] })).map((row) => row.id)).toEqual(["msg_lower_1"]);
    expect(priceChangesOf(order({ priceDiscussion: { status: "lowered", priceChanges: [LOWERED_AGAIN] } })).map((row) => row.id)).toEqual(["msg_lower_2"]);
  });

  it("an older GRIDGO with no history reads as none, and its discussion as before", () => {
    const old = order({ priceDiscussion: { status: "agreed", startedAt: null, deadlineAt: null, listedPrintingMinor: 3600 } });
    expect(priceChangesOf(old)).toEqual([]);
    expect(priceDiscussionOf(old)?.status).toBe("agreed");
    expect(priceDiscussionOf(old)?.priceChanges).toBeUndefined();
  });

  it("the latest change decides: lowered, lowered again, or raised after", () => {
    expect(latestLowered(changes([RAISED, LOWERED]))?.newTotalMinor).toBe(2900);
    expect(latestLowered(changes([RAISED, LOWERED, LOWERED_AGAIN]))?.newTotalMinor).toBe(2500);
    expect(latestLowered(changes([RAISED]))).toBeNull();
    expect(loweredTotalLine({ newTotalMinor: 2500 })).toBe("Shop lowered the price · New total ₱25.00");
  });
});

describe("the chat line", () => {
  const line = { id: "msg_lower_1", body: "The shop lowered the price.", mine: false, senderShop: "Sample Print Hub", systemEvent: "price_lowered", createdAt: LOWERED.at };

  it("reads the system event with its new total", () => {
    const message = expressMessageFrom({ ...line, priceChange: LOWERED });
    expect(message?.systemEvent).toBe("price_lowered");
    expect(message?.priceChange?.newTotalMinor).toBe(2900);
    expect(systemLine(message!, "Sample Print Hub")).toBe("Shop lowered the price");
  });

  it("without a price change it is still the plain line, never the server's sentence", () => {
    const message = expressMessageFrom(line);
    expect(message?.priceChange).toBeNull();
    expect(systemLine(message!, "Sample Print Hub")).toBe("Shop lowered the price");
  });

  it("draws the card's rows, and keeps the fee inside the total when it is switched off", () => {
    const [change] = changes([LOWERED]);
    expect(loweredCard(change, true)).toEqual({
      heading: "Shop lowered the price",
      printing: { label: "Printing", was: "₱50.01", now: "₱24.00" },
      fee: { label: "GRIDGO service fee", was: null, now: "₱5.00" },
      extras: null,
      delivery: null,
      discount: null,
      total: { label: "New total", was: "₱60.50", now: "₱29.00" },
      note: "Applied at once. No need to agree.",
    });
    const hidden = loweredCard(change, false);
    expect(hidden.printing).toBeNull();
    expect(hidden.fee).toBeNull();
    expect(hidden.total.now).toBe("₱29.00");
  });

  it("notifications name it", () => {
    expect(priceNoticeStamp("express_price_lowered")).toBe("PRICE LOWERED");
  });
});

describe("a card a lower price replaced", () => {
  const offer = { id: "offer_1", sentAt: "2026-12-03T00:01:00.000Z" };

  it("an agreed card, then a lower price: replaced by the newest lower price", () => {
    expect(offerReplacedBy(offer, changes([RAISED, LOWERED]), "agreed")?.newTotalMinor).toBe(2900);
    expect(offerReplacedBy(offer, changes([RAISED, LOWERED, LOWERED_AGAIN]), "agreed")?.newTotalMinor).toBe(2500);
  });

  it("an agreed card with no lower price stays the price", () => {
    expect(offerReplacedBy(offer, changes([RAISED]), "agreed")).toBeNull();
    expect(offerReplacedBy(offer, [], "agreed")).toBeNull();
  });

  it("a pending card the lower price closed", () => {
    expect(offerReplacedBy(offer, changes([LOWERED]), "lowered")?.newTotalMinor).toBe(2900);
    expect(offerOutcomeLine("lowered")).toBe("The shop lowered the price instead. No need to agree.");
  });

  it("a card sent after the lower price is its own", () => {
    const later = { id: "offer_2", sentAt: "2026-12-03T00:05:00.000Z" };
    expect(offerReplacedBy(later, changes([LOWERED]), "price_sent")).toBeNull();
  });
});

describe("starting to pay", () => {
  it("reads the amount GRIDGO holds", () => {
    expect(heldAmountMinor(order({ payment: { start: { at: "x", amountMinor: 2900, expiresAt: "y" } } }))).toBe(2900);
    expect(heldAmountMinor(order({ payment: { start: null } }))).toBeNull();
    expect(heldAmountMinor(order({}))).toBeNull();
  });

  it("an older GRIDGO without the route pays as before; an order's own 404 does not", () => {
    expect(payStartFailure(new ApiError(404, { error: "not_found" }))).toEqual({ kind: "legacy" });
    expect(payStartFailure(new ApiError(404, { error: "order_not_found" })).kind).toBe("refused");
  });

  // Review of #558, finding 1: only the older GRIDGO's own JSON answer pays as before.
  it("a blank, HTML or gateway 404, or a 405, is a failure with no QR", () => {
    expect(payStartFailure(new ApiError(404, "<html><body>Not Found</body></html>"))).toEqual({ kind: "failed" });
    expect(payStartFailure(new ApiError(404, null))).toEqual({ kind: "failed" });
    expect(payStartFailure(new ApiError(404, {}))).toEqual({ kind: "failed" });
    expect(payStartFailure(new ApiError(405, {}))).toEqual({ kind: "failed" });
    expect(payStartFailure(new ApiError(405, { error: "method_not_allowed" }))).toEqual({ kind: "failed" });
  });

  it("uses a start answer only when it is this order's, with a whole amount", () => {
    const answer = (orderId: unknown, amountMinor: unknown) => ({ orderId, paymentStart: { amountMinor } });
    expect(startedAmountMinor(answer("order_1", 2900), "order_1")).toBe(2900);
    expect(startedAmountMinor(answer("order_1", 0), "order_1")).toBe(0);
    expect(startedAmountMinor(answer("order_2", 2900), "order_1")).toBeNull();
    expect(startedAmountMinor(answer("order_1", -1), "order_1")).toBeNull();
    expect(startedAmountMinor(answer("order_1", 29.5), "order_1")).toBeNull();
    expect(startedAmountMinor(answer("order_1", "2900"), "order_1")).toBeNull();
    expect(startedAmountMinor(null, "order_1")).toBeNull();
  });

  it("a refusal says why; no answer is a failure to retry", () => {
    expect(payStartFailure(new ApiError(409, { error: "express_payment_not_due" }))).toEqual({
      kind: "refused",
      code: "express_payment_not_due",
      line: "This order is no longer waiting for payment. Here is where it stands now.",
    });
    expect(payStartFailure(new ApiError(409, { error: "express_payment_expired" })).kind).toBe("refused");
    expect(payStartFailure(new ApiError(503, {}))).toEqual({ kind: "failed" });
    expect(payStartFailure(new TypeError("Network request failed"))).toEqual({ kind: "failed" });
  });

  it("tells a client who paid the earlier amount not to pay again", () => {
    expect(alreadyPaidLine(4350)).toBe("Already paid ₱43.50? Do not pay again. Message GRIDGO and keep your receipt.");
  });

  it("says a changed price in plain words", () => {
    expect(priceChangedLine(2900)).toBe("The shop changed the price to ₱29.00.");
  });
});

// The type stays honest about what GRIDGO sends.
const typed: ExpressPriceChange = changes([LOWERED])[0];
void typed;

// Review of #558, finding 5: the newest history across the order's and the chat's reads.
describe("the newest price history", () => {
  it("joins the order's and the chat's rows, oldest first, each once", () => {
    const fromOrder = changes([RAISED]);
    const fromChat = changes([RAISED, LOWERED]);
    expect(newestPriceChanges(fromOrder, fromChat).map((row) => row.id)).toEqual(["offer_1", "msg_lower_1"]);
    expect(newestPriceChanges(fromChat, fromOrder).map((row) => row.id)).toEqual(["offer_1", "msg_lower_1"]);
    expect(newestPriceChanges(changes([LOWERED_AGAIN]), changes([RAISED, LOWERED])).map((row) => row.id)).toEqual([
      "offer_1",
      "msg_lower_1",
      "msg_lower_2",
    ]);
    expect(newestPriceChanges([], [])).toEqual([]);
  });

  it("a stale order read no longer keeps an agreed card that a later lower replaced", () => {
    const joined = newestPriceChanges(changes([RAISED]), changes([RAISED, LOWERED]));
    expect(offerReplacedBy({ id: "offer_1", sentAt: RAISED.at }, joined, "agreed")?.newTotalMinor).toBe(2900);
  });
});

describe("an offer notice a lower price superseded", () => {
  const row = (id: string, type: string, at: string) =>
    ({ id, userId: "client_1", read: false, at, title: "The shop sent a new price", body: "Open the Express chat to agree or disagree.", type, orderId: "order_1", orderState: "supplier_assigned", fulfillmentMode: "pickup" }) as never;
  const offer = row("n1", "express_price_offer_sent", "2026-12-03T00:02:00.000Z");
  const lowered = row("n2", "express_price_lowered", "2026-12-03T00:03:00.000Z");

  it("no longer asks the client to decide or agree", () => {
    const view = presentNotification(offer, { jobRows: [lowered, offer] });
    expect(view.stamp).not.toBe("NEW PRICE TO DECIDE");
    expect(view.lane).toBe("update");
    expect(`${view.title} ${view.body}`).not.toMatch(/agree or disagree|decide/i);
    expect(view.title).toBe("The shop lowered the price instead");
  });

  it("an offer with no later lower still asks", () => {
    const view = presentNotification(offer, { jobRows: [offer] });
    expect(view.stamp).toBe("NEW PRICE TO DECIDE");
    expect(view.lane).toBe("need_you");
  });
});
