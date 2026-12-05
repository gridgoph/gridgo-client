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

import type { ExpressOrder, ExpressPriceDiscussion, ExpressPriceOffer, ExpressProductUnit, Order } from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { readExpressProduct, readPriceDiscussion } from "@/lib/priceDiscussionPayload";
import { serverClockKnown } from "@/lib/serverClock";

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
  printing: OfferRow;
  /** "₱3.00 → ₱4.50 per page"; null when the fee is folded in or a side is unknown. */
  perUnit: string | null;
  fee: OfferRow | null;
  extras: OfferRow | null;
  delivery: OfferRow | null;
  total: string;
  /** "New total", or "Total" on an Ask price card, which has no earlier total. */
  totalLabel: string;
  agreeLabel: string;
};

/**
 * The card as P1-R4 draws it. With GRIDGO's fee switched off for clients the
 * fee stays inside Printing and no per-unit shop price is said.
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
  // An Ask price card is the shop's first price, so nothing about it is new (gridgo-api#530).
  const heading = `${offer.source === "ask_price" ? "Price" : "New price"} from ${input.shop}`;
  return {
    eyebrow: heading.toUpperCase(),
    heading,
    reason: offer.reason ? (PRICE_REASON_LABELS[offer.reason] ?? null) : null,
    note: offer.note,
    printing: { label, was: oldPrinting != null ? formatPhp(oldPrinting) : null, now: formatPhp(newPrinting) },
    // A first price (Ask price) has nothing to compare: its own rate, as a priced shop's card says it.
    perUnit:
      input.showFee && newUnit != null
        ? oldUnit != null
          ? `${formatPhp(oldUnit)} → ${formatPhp(newUnit)} per ${unit}`
          : `${formatPhp(newUnit)} per ${unit}`
        : null,
    fee:
      input.showFee && feeKnown
        ? {
            label: "GRIDGO fee",
            was: old?.gridgoFeeMinor != null ? formatPhp(old.gridgoFeeMinor) : null,
            now: formatPhp(fresh.gridgoFeeMinor as number),
          }
        : null,
    extras: extras > 0 ? { label: "Extras", was: null, now: formatPhp(extras) } : null,
    delivery: delivery > 0 ? { label: "Delivery", was: null, now: formatPhp(delivery) } : null,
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
