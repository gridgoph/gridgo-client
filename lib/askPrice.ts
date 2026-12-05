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

import type { ExpressOrder, ExpressPriceDiscussion, Order } from "@/lib/api";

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
 * Why an Ask price ended without a price, as the no-deal sheet and panel say
 * it. `declined` is the shop's Not now; `timed_out` is the minute running out.
 * Anything else (prices sent for GRIDGO's review) is said plainly as no price.
 */
export function askNoDealLine(shop: string, status: ExpressPriceDiscussion["status"] | null | undefined): string {
  switch (status) {
    case "declined":
      return `${shop} said not now. Nothing is charged.`;
    case "timed_out":
      return `${shop} did not send prices in time. Nothing is charged.`;
    default:
      return `${shop} could not give you a price now. Nothing is charged.`;
  }
}

/** The no-deal heading after an Ask price. */
export function askNoDealTitle(shop: string): string {
  return `No price from ${shop}`;
}

/** Copy for a refused Ask: the map is read again for a stale pin. */
export function askErrorLine(code: string | null): string {
  switch (code) {
    case "express_ask_price_unavailable":
      return "That shop can't be asked right now. The map is up to date again.";
    case "express_preview_required":
    case "express_preview_pending":
      return "Your files changed. Check the preview again, then ask.";
    case "file_not_ready":
      return "Your files are still being checked. Try again in a moment.";
    default:
      return code ? "GRIDGO could not send that. Try again." : "That did not go through. Check your connection and try again.";
  }
}
