/*
  Express price discussion, the client's side (report 14BC3220,
  gridgoph/gridgo-api#529; contract in gridgo-api `docs/EXPRESS_API.md`,
  "Price discussion").

  A shop whose file costs more to print than its listed price taps Discuss
  price. GRIDGO pauses the shop's minute, gives both sides five minutes in the
  Express chat, and the shop sends one price card. The client agrees (the job
  is accepted at the new price and Pay opens) or disagrees; disagreeing, or
  five minutes without Agree, opens "Where should it go?": the nearest shop at
  the client's price, or the map. A minute on that sheet without a choice and
  GRIDGO sends it to the nearest shop itself. Nothing is charged.

  Rules the screens are built on:
  - The server owns every clock. A deadline is drawn, never acted on here: at
    zero the screen reads GRIDGO again and GRIDGO says what happened.
  - One card per shop per order: only the discussion's own current offer, in
    `price_sent`, carries Agree and Disagree.
  - Prices are said in the product's own unit (`product.unit`), never a name.
  - Products with `requiresManualSelection` (Plans, A3) go to the map on no deal.

  Only reading and wording lives here; the screens draw it.
*/

import type { ExpressOrder, ExpressPriceChange, ExpressPriceDiscussion, ExpressPriceOffer, ExpressProductUnit, Order } from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { expressSplit } from "@/lib/expressMoneySplit";
import { readExpressProduct, readPriceChanges, readPriceDiscussion } from "@/lib/priceDiscussionPayload";
import { serverClockKnown } from "@/lib/serverClock";
import { EXPRESS_SERVICE_FEE_LABEL } from "@/lib/serviceFee";

/** The five minutes both sides share, for the ring's fraction. */
export const DISCUSSION_SECONDS = 5 * 60;

export const PRICE_REASON_LABELS: Record<string, string> = {
  heavy_ink_or_photos: "Heavy ink or photos",
  special_paper: "Special paper",
  file_needs_fixing: "File needs fixing",
  other: "Other",
};

/** The order's discussion, read defensively; null when there is none. */
export function priceDiscussionOf(order: Pick<Order, "expressOrder"> | null | undefined): ExpressPriceDiscussion | null {
  if (order?.expressOrder?.priceMode === "fixed") return null;
  return readPriceDiscussion((order?.expressOrder as { priceDiscussion?: unknown } | null | undefined)?.priceDiscussion);
}

/** The product and its unit: the discussion's snapshot, else the order's. */
export function productOf(
  order: Pick<Order, "expressOrder"> | null | undefined,
  discussion?: ExpressPriceDiscussion | null,
): ExpressProductUnit | null {
  return discussion?.offer?.product ?? discussion?.product ?? readExpressProduct((order?.expressOrder as { product?: unknown } | null)?.product);
}

/** Talking: the shop's minute is paused and the five minutes run. */
export function isDiscussing(discussion: ExpressPriceDiscussion | null | undefined): discussion is ExpressPriceDiscussion {
  return discussion?.status === "discussing" || discussion?.status === "price_sent";
}

/** Plans and A3: a no-deal always opens the map, never the nearest shop. */
export function mapOnly(product: ExpressProductUnit | null | undefined): boolean {
  return product?.requiresManualSelection === true;
}

/** "12 pages", "1 sheet". */
export function unitCountLine(product: ExpressProductUnit | null | undefined): string | null {
  const count = product?.unitCount;
  if (!count) return null;
  const unit = product?.unit || "page";
  return `${count} ${count === 1 ? unit : `${unit}s`}`;
}

/** The printing price per unit, rounded half-up to a centavo — GRIDGO's own rule. */
export function perUnitMinor(printingMinor: number, unitCount: number | null | undefined): number | null {
  if (!unitCount || unitCount <= 0) return null;
  const count = BigInt(unitCount);
  return Number((2n * BigInt(printingMinor) + count) / (2n * count));
}

/** The bar before a card: "Listed price ₱36.00 (₱3.00 per page)". */
export function listedPriceLine(discussion: ExpressPriceDiscussion, product: ExpressProductUnit | null): string | null {
  const listed = discussion.listedPrintingMinor;
  if (listed == null) return null;
  const each = perUnitMinor(listed, product?.unitCount);
  return each != null ? `Listed price ${formatPhp(listed)} (${formatPhp(each)} per ${product?.unit || "page"})` : `Listed price ${formatPhp(listed)}`;
}

/**
 * What happens if the five minutes run out, as the bar says it once a card is
 * in (P1-R4). After an Ask price there is no earlier price to keep, so no deal
 * always opens the map (gridgo-api#530).
 */
export function noDealInTimeLine(product: ExpressProductUnit | null, askPrice = false): string {
  return askPrice || mapOnly(product)
    ? "No deal in time? You pick another shop on the map."
    : "No deal in time? We send it to the nearest shop at your price.";
}

/** The yellow bar's line after "Discussing price ·". */
export function discussionBarLine(discussion: ExpressPriceDiscussion, product: ExpressProductUnit | null): string {
  const ask = discussion.source === "ask_price";
  if (discussion.status === "price_sent") return noDealInTimeLine(product, ask);
  return listedPriceLine(discussion, product) ?? noDealInTimeLine(product, ask);
}

/** Whether this card is the one the client can still answer. The clock is GRIDGO's to close. */
export function canAnswer(discussion: ExpressPriceDiscussion | null | undefined, offerId: string): boolean {
  return discussion?.status === "price_sent" && discussion.offer?.id === offerId;
}

/**
 * Whether the five minutes are over as far as this phone can say: only on
 * GRIDGO's clock. Without it (a browser), only GRIDGO's own status ends them.
 */
export function discussionLapsed(
  discussion: ExpressPriceDiscussion | null | undefined,
  now: number,
  clockKnown: boolean = serverClockKnown(),
): boolean {
  if (!isDiscussing(discussion) || !clockKnown) return false;
  const deadline = Date.parse(discussion.deadlineAt ?? "");
  return !Number.isNaN(deadline) && deadline <= now;
}

export type OfferRow = {
  label: string;
  /** Struck through: the price before. Null when there is none to compare. */
  was: string | null;
  now: string;
};

export type OfferCard = {
  eyebrow: string;
  /** The eyebrow as it is spoken: "Price from Bajada Copy Centre". */
  heading: string;
  reason: string | null;
  note: string | null;
  /** Null when the offer's parts do not add up to its total: the card says the total alone (7AF18935). */
  printing: OfferRow | null;
  /** "₱3.00 → ₱4.50 per page"; null when the fee is folded in or a side is unknown. */
  perUnit: string | null;
  fee: OfferRow | null;
  extras: OfferRow | null;
  delivery: OfferRow | null;
  /** What GRIDGO took off: the offer sends the discounted total, not the discount. */
  discount: OfferRow | null;
  total: string;
  /** "New total", or "Total" on an Ask price card, which has no earlier total. */
  totalLabel: string;
  agreeLabel: string;
};

/**
 * The card as P1-R4 draws it. Without a fee to name (`showFee` false: zero or
 * unknown, see `expressShowsServiceFee`) the fee stays inside Printing and no
 * per-unit shop price is said. The rows are drawn only when they add up to
 * the total; a gap above it is the discount the offer does not name.
 */
export function offerCard(
  offer: ExpressPriceOffer,
  input: { shop: string; product: ExpressProductUnit | null; showFee: boolean },
): OfferCard {
  const product = offer.product ?? input.product;
  const unit = product?.unit || "page";
  const count = unitCountLine(product);
  const label = count ? `Printing · ${count}` : "Printing";
  const old = offer.oldPrice;
  const fresh = offer.newPrice;
  const feeKnown = fresh.gridgoFeeMinor != null;
  const sum = (side: typeof old) => (side ? side.printingMinor + (input.showFee ? 0 : (side.gridgoFeeMinor ?? 0)) : null);
  const oldPrinting = sum(old);
  const newPrinting = sum(fresh) as number;
  const oldUnit = old ? (old.perUnitMinor ?? perUnitMinor(old.printingMinor, product?.unitCount)) : null;
  const newUnit = fresh.perUnitMinor ?? perUnitMinor(fresh.printingMinor, product?.unitCount);
  const extras = offer.extrasMinor ?? 0;
  const delivery = offer.deliveryFeeMinor ?? 0;
  const total = formatPhp(offer.totalMinor);
  const split = expressSplit({
    printingMinor: fresh.printingMinor,
    feeMinor: fresh.gridgoFeeMinor ?? 0,
    extrasMinor: extras,
    deliveryMinor: delivery,
    totalMinor: offer.totalMinor,
    unnamedDiscount: "Discount",
  });
  const discount = split?.discounts[0] ?? null;
  // An Ask price card is the shop's first price, so nothing about it is new (gridgo-api#530).
  const heading = `${offer.source === "ask_price" ? "Price" : "New price"} from ${input.shop}`;
  return {
    eyebrow: heading.toUpperCase(),
    heading,
    reason: offer.reason ? (PRICE_REASON_LABELS[offer.reason] ?? null) : null,
    note: offer.note,
    printing: split ? { label, was: oldPrinting != null ? formatPhp(oldPrinting) : null, now: formatPhp(newPrinting) } : null,
    // A first price (Ask price) draws no rate: the offer's rate is the shop's
    // own, without GRIDGO's fee, so it would disagree with the total paid.
    perUnit: split && input.showFee && oldUnit != null && newUnit != null ? `${formatPhp(oldUnit)} → ${formatPhp(newUnit)} per ${unit}` : null,
    fee:
      split && input.showFee && feeKnown
        ? {
            label: EXPRESS_SERVICE_FEE_LABEL,
            was: old?.gridgoFeeMinor != null ? formatPhp(old.gridgoFeeMinor) : null,
            now: formatPhp(fresh.gridgoFeeMinor as number),
          }
        : null,
    extras: split && extras > 0 ? { label: "Extras", was: null, now: formatPhp(extras) } : null,
    delivery: split && delivery > 0 ? { label: "Delivery", was: null, now: formatPhp(delivery) } : null,
    discount: discount ? { label: discount.label, was: null, now: `−${formatPhp(discount.minor)}` } : null,
    total,
    totalLabel: offer.source === "ask_price" ? "Total" : "New total",
    agreeLabel: `Agree · ${total}`,
  };
}

/** Where a card stands once it can no longer be answered. */
export function offerOutcomeLine(status: ExpressPriceDiscussion["status"] | null | undefined): string | null {
  switch (status) {
    case "agreed":
      return "You agreed to this price.";
    case "lowered":
      return "The shop lowered the price instead. No need to agree.";
    case "disagreed":
      return "You said no to this price. Nothing is charged.";
    case "timed_out":
      return "Time ran out on this price. Nothing is charged.";
    case "declined":
      return "The shop declined. Nothing is charged.";
    case "cancelled":
      return "You cancelled this request.";
    case "discussing":
    case "price_sent":
      return "A newer price replaced this one.";
    default:
      return null;
  }
}

/** Said wherever a shop's lower price shows: in chat, on Pay and on the order (gridgo-api#570). */
export const PRICE_LOWERED_LINE = "Shop lowered the price";

/**
 * Every applied price change on the order, oldest first: the order's own
 * history, else the discussion's. Empty from a GRIDGO that sends neither.
 */
export function priceChangesOf(order: Pick<Order, "expressOrder"> | null | undefined): ExpressPriceChange[] {
  const express = order?.expressOrder as { priceChanges?: unknown; priceDiscussion?: { priceChanges?: unknown } } | null | undefined;
  const own = readPriceChanges(express?.priceChanges);
  return own.length ? own : readPriceChanges(express?.priceDiscussion?.priceChanges);
}

/**
 * The newest price history across two reads (the order's and the chat's): each
 * row once, oldest first. Either read can be a step behind the other, so
 * neither wins whole (review of #558, finding 5).
 */
export function newestPriceChanges(
  a: readonly ExpressPriceChange[],
  b: readonly ExpressPriceChange[],
): ExpressPriceChange[] {
  const rows = new Map<string, ExpressPriceChange>();
  for (const row of [...a, ...b]) rows.set(row.id, row);
  return [...rows.values()]
    .map((row, index) => ({ row, index, at: Date.parse(row.at ?? "") }))
    .sort((x, y) => (Number.isFinite(x.at) && Number.isFinite(y.at) && x.at !== y.at ? x.at - y.at : x.index - y.index))
    .map(({ row }) => row);
}

/** An offer notice a later lower price answered: it no longer asks anything. */
export function offerNoticeSuperseded(
  notice: { type?: string | null; at: string; orderId?: string | null },
  jobRows: readonly { type?: string | null; at: string; orderId?: string | null }[],
): boolean {
  if (notice.type !== "express_price_offer_sent") return false;
  const at = Date.parse(notice.at);
  return jobRows.some(
    (row) => row.type === "express_price_lowered" && row.orderId === notice.orderId && Date.parse(row.at) > at,
  );
}

export const SUPERSEDED_OFFER_NOTICE = {
  title: "The shop lowered the price instead",
  body: "No need to agree. Open the Express chat to see the new total.",
};

/** The price in force came from a shop's lower price: the newest change, when it is a lower one. */
export function latestLowered(changes: readonly ExpressPriceChange[]): ExpressPriceChange | null {
  const last = changes.at(-1);
  return last?.direction === "lowered" ? last : null;
}

/** "Shop lowered the price · New total ₱29.00". */
export function loweredTotalLine(change: Pick<ExpressPriceChange, "newTotalMinor">): string {
  return `${PRICE_LOWERED_LINE} · New total ${formatPhp(change.newTotalMinor)}`;
}

/**
 * A price card the shop's lower price replaced, and the lower price in force
 * now: a card answered or superseded before the newest lower price. A card
 * sent after it (a raise from the lowered price) is still its own.
 */
export function offerReplacedBy(
  offer: Pick<ExpressPriceOffer, "id" | "sentAt">,
  changes: readonly ExpressPriceChange[],
  status?: ExpressPriceDiscussion["status"] | null,
): ExpressPriceChange | null {
  const lowered = latestLowered(changes);
  if (!lowered) return null;
  // The history names the agreed card by its id: it is replaced when a lower price comes after it.
  const agreedAt = changes.findIndex((change) => change.id === offer.id);
  if (agreedAt >= 0) return agreedAt < changes.length - 1 ? lowered : null;
  // A pending card the lower price superseded closes the discussion as `lowered`.
  if (status === "lowered") return lowered;
  const sent = Date.parse(offer.sentAt ?? "");
  const loweredAt = Date.parse(lowered.at ?? "");
  return !Number.isNaN(sent) && !Number.isNaN(loweredAt) && loweredAt > sent ? lowered : null;
}

export type LoweredCard = {
  heading: string;
  printing: OfferRow | null;
  fee: OfferRow | null;
  extras: OfferRow | null;
  delivery: OfferRow | null;
  discount: OfferRow | null;
  total: OfferRow;
  note: string;
};

/**
 * The shop's lower price as the chat draws it (gridgo-api#570): the card's
 * rows, no Agree or Disagree. Without a fee to name (`showFee` false) the fee
 * stays inside the total and no printing price is said apart from it.
 *
 * A change carries no delivery or discount, so the order's own delivery
 * (`deliveryMinor`, zero on pick up, null when unknown) completes it; a gap
 * above the total is a discount. Parts that do not add up are not drawn:
 * the new total stands alone (7AF18935).
 */
export function loweredCard(change: ExpressPriceChange, showFee: boolean, deliveryMinor: number | null = 0): LoweredCard {
  const parts =
    deliveryMinor != null
      ? expressSplit({
          printingMinor: change.newPrintingMinor,
          feeMinor: change.gridgoFeeMinor,
          extrasMinor: change.extrasMinor,
          deliveryMinor,
          totalMinor: change.newTotalMinor,
          unnamedDiscount: "Discount",
        })
      : null;
  // A positive fee is drawn only where it may be named; a zero fee never is, and
  // the delivery and discount are still explained (7AF18935 second review).
  const split =
    parts && (parts.feeMinor > 0 ? showFee : parts.extrasMinor > 0 || parts.deliveryMinor > 0 || parts.discounts.length > 0)
      ? parts
      : null;
  const discount = split?.discounts[0] ?? null;
  return {
    heading: PRICE_LOWERED_LINE,
    printing: split
      ? { label: "Printing", was: change.oldPrintingMinor != null ? formatPhp(change.oldPrintingMinor) : null, now: formatPhp(split.printingMinor) }
      : null,
    fee: split && split.feeMinor > 0 ? { label: EXPRESS_SERVICE_FEE_LABEL, was: null, now: formatPhp(split.feeMinor) } : null,
    extras: split && split.extrasMinor > 0 ? { label: "Extras", was: null, now: formatPhp(split.extrasMinor) } : null,
    delivery: split && split.deliveryMinor > 0 ? { label: "Delivery", was: null, now: formatPhp(split.deliveryMinor) } : null,
    discount: discount ? { label: discount.label, was: null, now: `−${formatPhp(discount.minor)}` } : null,
    total: { label: "New total", was: change.oldTotalMinor != null ? formatPhp(change.oldTotalMinor) : null, now: formatPhp(change.newTotalMinor) },
    note: "Applied at once. No need to agree.",
  };
}

/** The no-deal sheet (P1-R5). After an Ask price, `askLine` says why no price came. */
export function noDealSheet(input: { shop: string; totalMinor: number | null; askReason?: string | null }) {
  // After an Ask price the reason leads: there was never a price to keep (gridgo-api#530).
  return {
    title: input.askReason ?? "No problem. Where should it go?",
    line:
      (input.askReason ? "Pick another shop. Nothing is charged." : null) ??
      (input.totalMinor != null
        ? `No deal with ${input.shop}. Your price stays ${formatPhp(input.totalMinor)}. Nothing is charged.`
        : `No deal with ${input.shop}. Nothing is charged.`),
    nearest: {
      title: "Send to nearest shop at my price",
      line: "Next open shop near you, same printing price. They get 1 minute to accept.",
    },
    map: {
      title: "Find a shop myself",
      line: `Open the map with sort and filters (price, verified, open now). ${input.shop} is hidden for this order.`,
    },
  };
}

/** Whether the nearest-shop choice is on offer (not after an Ask price, which has no price to keep). */
export function samePriceOffered(express: Pick<ExpressOrder, "reroute"> | null | undefined): boolean {
  const reroute = express?.reroute;
  return reroute?.samePriceAvailable !== false && (reroute?.options ?? ["same_price"]).includes("same_price");
}

/** Copy for a refused Agree, Disagree or no-deal choice. `message` is GRIDGO's own, when it sent one. */
export function priceErrorLine(code: string | null, message?: string | null): string {
  switch (code) {
    case "express_fixed_price":
      return "This request uses the listed price. No price agreement is needed.";
    case "express_price_discussion_expired":
      return "Time ran out on this price. See where your order goes next.";
    case "express_price_discussion_closed":
    case "express_price_offer_not_current":
      return "This price is no longer open. Your order is up to date now.";
    case "express_price_unpayable":
      return message?.trim() || "This total cannot be paid with the payment methods open now. Tap Disagree to send it elsewhere.";
    case "express_price_payment_started":
      return "Payment has already started on this order.";
    case "express_price_choice_expired":
      return "Time ran out, so GRIDGO is moving your order for you.";
    case "express_reroute_not_waiting":
      return "Your order already moved on. It is up to date now.";
    case "express_shop_unavailable":
      return "No shop can take it at your price right now. Find a shop on the map.";
    default:
      return code ? "GRIDGO could not do that. Try again." : "That did not go through. Check your connection and try again.";
  }
}

const RANK: Record<string, number> = { discussing: 0, price_sent: 1 };

/** Of two reads of the same discussion, the one further along (a card in beats none; an end beats both). */
export function newerDiscussion(
  a: ExpressPriceDiscussion | null,
  b: ExpressPriceDiscussion | null,
): ExpressPriceDiscussion | null {
  if (!a || !b) return a ?? b;
  const rank = (row: ExpressPriceDiscussion) => RANK[row.status] ?? 2;
  return rank(a) >= rank(b) ? a : b;
}

/**
 * The inbox stamp for a price discussion notice: where the price stands, never
 * the pickup counter's wording (the job is still deciding its shop).
 */
const PRICE_NOTICE_STAMPS: Record<string, string> = {
  express_price_discussion_started: "DISCUSSING PRICE",
  express_price_lowered: "PRICE LOWERED",
  express_price_offer_sent: "NEW PRICE TO DECIDE",
  express_price_timed_out: "CHOOSE WHERE IT GOES",
  express_price_find_shop: "PICK ANOTHER SHOP",
  express_price_declined: "SHOP DECLINED",
};

export function priceNoticeStamp(type: string | null | undefined): string | null {
  return type ? (PRICE_NOTICE_STAMPS[type] ?? null) : null;
}

/** An unanswered card, or a choice of shop, waits on the client while the order still waits on a shop. */
const PRICE_ASKS = new Set(["express_price_offer_sent", "express_price_timed_out", "express_price_find_shop"]);

export function priceNoticeNeedsYou(type: string | null | undefined, orderState: string | null | undefined): boolean {
  return !!type && PRICE_ASKS.has(type) && (orderState == null || orderState === "supplier_assigned");
}
