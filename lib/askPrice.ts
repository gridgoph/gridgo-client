/*
  Ask price, the client's side (gridgo-api#530, `docs/EXPRESS_API.md#ask-price`).

  A shop that is approved and open but has no live rate for this print shows
  on the Express map as "Ask this shop". The client sends the prepared files;
  the shop has one minute (GRIDGO's `acceptBy`) to enter its own prices. Its
  prices arrive as the usual price card (Agree, then Pay). "Not now", a minute
  with no prices, or prices sent for review all end in the usual no-deal
  choice, where the client picks another shop.

  Rules the screens are built on:
  - GRIDGO decides everything: the pins come only while Ask price is switched
    on, and every clock is GRIDGO's. There is no local switch.
  - No price is said before the shop enters one.
*/

import type { ExpressOrder, ExpressPriceDiscussion, ExpressShop, Order } from "@/lib/api";

/** Whether this attempt was an Ask price: the order's flag, else its discussion's source. */
export function isAskPriceOrder(order: Pick<Order, "expressOrder"> | null | undefined): boolean {
  const express = order?.expressOrder as (ExpressOrder & { priceDiscussion?: { source?: string | null } | null }) | null | undefined;
  return express?.askPrice === true || express?.priceDiscussion?.source === "ask_price";
}

/** The raw discussion status, including `awaiting_prices`, which the typed reader leaves out. */
function rawStatus(order: Pick<Order, "expressOrder">): string | null {
  const raw = (order.expressOrder as { priceDiscussion?: { status?: unknown } | null } | null | undefined)?.priceDiscussion?.status;
  return typeof raw === "string" ? raw : null;
}

/** The shop still has its minute to enter prices. */
export function awaitingPrices(order: Pick<Order, "expressOrder">): boolean {
  return isAskPriceOrder(order) && rawStatus(order) === "awaiting_prices";
}

/** The waiting panel's three steps for an Ask price. */
export const ASK_STEPS = ["Sent to the shop", "Shop is setting its prices", "You agree to the price, then pay"] as const;

/** Under the countdown while the shop has its minute. */
export const ASK_WAIT_LINE =
  "The shop has 1 minute to send its prices. No prices in time, or they say not now? You choose another shop. Nothing is charged.";

/**
 * How an Ask price ended without a deal, as the no-deal sheet and panels say
 * it. The status and the card are read together: a `timed_out` with a card
 * is the client's five minutes running out on a price the shop did send; one
 * without a card is the shop's minute running out. `declined` without a card
 * is the shop's Not now. Anything else with no card (prices sent for
 * GRIDGO's review) is said plainly as no price.
 */
export function askNoDealLine(
  shop: string,
  discussion: Pick<ExpressPriceDiscussion, "status" | "offer"> | null | undefined,
): string {
  return `${askNoDealReason(shop, discussion)}. Nothing is charged.`;
}

/** The reason alone, as the no-deal sheet's heading says it. */
export function askNoDealReason(
  shop: string,
  discussion: Pick<ExpressPriceDiscussion, "status" | "offer"> | null | undefined,
): string {
  const priced = discussion?.offer != null;
  switch (discussion?.status) {
    case "disagreed":
      return `You said no to ${shop}'s price`;
    case "timed_out":
      return priced ? `Time ran out on ${shop}'s price` : `${shop} did not send prices in time`;
    case "declined":
      return priced ? `${shop} withdrew its price` : `${shop} said not now`;
    default:
      return `${shop} could not give you a price now`;
  }
}

/**
 * The asked shop's card as the waiting and Pay screens' map draws it: the
 * chosen shop, no longer a call to ask. Its pin carries the agreed total once
 * the client agreed, and only the shop's mark before that.
 */
export function askedPinCard(
  card: ExpressShop,
  order: Pick<Order, "expressOrder">,
): ExpressShop {
  const discussion = order.expressOrder?.priceDiscussion;
  const agreed = discussion?.status === "agreed" ? (discussion.offer?.totalMinor ?? null) : null;
  const changes = order.expressOrder?.priceChanges ?? discussion?.priceChanges ?? [];
  const latestChanged = changes.length ? changes[changes.length - 1]?.newTotalMinor ?? null : null;
  const live = agreed != null ? (latestChanged ?? agreed) : null;
  return {
    ...card,
    askPrice: false,
    expressAvailable: true,
    selectable: true,
    pricePending: false,
    quote: null,
    price: live != null ? { totalMinor: live, printedPages: 0, perPageMinor: 0, perPageMixed: false } : null,
  };
}

/** An Ask whose answer was lost: GRIDGO may have it, and the retry is the same request. */
export const ASK_UNCERTAIN = "We could not confirm it was sent. Try again: the shop will not get it twice.";
/** A stale pin, while the map is read again. */
export const ASK_MAP_UPDATING = "That shop can't be asked right now. Updating the map…";
/** A stale pin, and the map could not be read again. */
export const ASK_MAP_NOT_UPDATED = "That shop can't be asked right now, and the map did not update. Try again.";

/** The no-deal heading after an Ask price: no price came, or no deal on the one that did. */
export function askNoDealTitle(shop: string, discussion?: Pick<ExpressPriceDiscussion, "offer"> | null): string {
  return discussion?.offer ? `No deal with ${shop}` : `No price from ${shop}`;
}

/** Copy for a refused Ask: the map is read again for a stale pin. */
export function askErrorLine(code: string | null): string {
  switch (code) {
    case "express_ask_price_unavailable":
      return "That shop can't be asked right now. Pick another shop.";
    case "approval_proof_required":
      // Express cannot collect a signed approval yet (gridgo-api#530 follow-up).
      return "This order needs an approval that Express can't collect yet. Choose a shop with a price, or order the regular way.";
    case "express_reroute_not_waiting":
      return "Your request already moved on. Here is where it is now.";
    case "express_preview_required":
    case "express_preview_pending":
      return "Your files changed. Check the preview again, then ask.";
    case "file_not_ready":
      return "Your files are still being checked. Try again in a moment.";
    default:
      return code ? "GRIDGO could not send that. Try again." : "That did not go through. Check your connection and try again.";
  }
}
