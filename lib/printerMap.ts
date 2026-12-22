/**
 * The full-screen map on Express "Who prints it?" (gridgo-client#478, report
 * 1A336F51; gridgo-api `docs/EXPRESS_API.md`, "Map pins, card facts and
 * filters").
 *
 * Pure rules: the five sorts, the filters and their live count, what each pin
 * says, the bottom bar's lines, the shop card's facts, and the Deliver
 * minimum. Every peso is the server's: a pin shows the card's
 * `price.totalMinor`, which is the checkout quote's own total. Nothing here
 * adds prices up to make a total.
 *
 * A home printer never gets a pin or a street. GRIDGO sends it with
 * `location: null` and a distance rounded up to 500 m; the map draws a dashed
 * circle over its barangay, placed from the barangay's public name alone
 * (`store/barangayAreas.ts`).
 */

import { formatPhp, type ExpressFeeRule, type ExpressPrinterLocation, type ExpressPaymentMethod, type ExpressService, type ExpressShop } from "@/lib/api";
import {
  distanceLabel as shopDistance,
  pickupWalkWords,
  readyLine,
  WALK_TIME_MAX_METERS,
  type ExpressFulfilment,
  type ExpressPrint,
} from "@/lib/express";
import { planSizeLabel, planTypeLabel } from "@/lib/expressPreview";
import type { DeliveryPause } from "@/lib/gridgoHours";
import { isHomePrinter } from "@/lib/homePrinter";
import { DAVAO_DOWNTOWN } from "@/lib/geocode";
import { clockLabel } from "@/lib/hubPickup";
import { reviewMoment } from "@/lib/operatingHours";
import { haversineMetres, isGeoPoint, type GeoPoint } from "@/lib/tracking";
import { expressShowsServiceFee, formatServiceFeeRate } from "@/lib/serviceFee";

export { pickupWalkWords, WALK_TIME_MAX_METERS };

export type MapSort = "nearest" | "cheapest" | "top_rated" | "fewest_jobs" | "ready_soonest";

export const MAP_SORTS: { value: MapSort; label: string; chip: string; detail: (pages: number | null) => string }[] = [
  { value: "nearest", label: "Nearest", chip: "Nearest", detail: () => "Closest to you first" },
  {
    value: "cheapest",
    label: "Cheapest total",
    chip: "Cheapest",
    detail: (pages) => (pages ? `Lowest price for these ${pages} ${pages === 1 ? "page" : "pages"}` : "Lowest price for this order"),
  },
  { value: "top_rated", label: "Top rated", chip: "Top rated", detail: () => "Highest stars from students" },
  { value: "fewest_jobs", label: "Shortest line", chip: "Shortest line", detail: () => "Fewest jobs ahead of you" },
  { value: "ready_soonest", label: "Ready soonest", chip: "Ready soonest", detail: () => "Earliest ready time" },
];

export const SORT_NOTE = "If a shop declines, we send your order to the next one in this order.";

/** A sort the map offers; anything older (Nearby, All Davao, Fastest, Lowest price) reads as Nearest. */
export function mapSort(sort: string | null | undefined): MapSort {
  if (sort === "fastest") return "ready_soonest";
  if (sort === "lowest_price") return "cheapest";
  return MAP_SORTS.some((option) => option.value === sort) ? (sort as MapSort) : "nearest";
}

export function sortChipLabel(sort: MapSort): string {
  return MAP_SORTS.find((option) => option.value === sort)?.chip ?? "Nearest";
}

export type PrinterKind = "any" | "shop" | "home";
export type PriceBasis = "total" | "perPage";

export type MapFilters = {
  verified: boolean;
  openNow: boolean;
  topShops: boolean;
  printerType: PrinterKind;
  priceBasis: PriceBasis;
  /** Inclusive bounds in centavos on the chosen basis; null is open-ended. */
  minMinor: number | null;
  maxMinor: number | null;
  services: ExpressService[];
  payments: ExpressPaymentMethod[];
};

export const NO_FILTERS: MapFilters = {
  verified: false,
  openNow: false,
  topShops: false,
  printerType: "any",
  priceBasis: "total",
  minMinor: null,
  maxMinor: null,
  services: [],
  payments: [],
};

export const SERVICE_OPTIONS: { value: ExpressService; label: string }[] = [
  { value: "stapling", label: "Stapling" },
  { value: "binding", label: "Binding" },
  { value: "lamination", label: "Lamination" },
  { value: "rush", label: "Rush" },
];

export const PAYMENT_OPTIONS: { value: ExpressPaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash at pickup" },
  { value: "qr_ph", label: "QR Ph" },
];

/** "Verified", "Open now", "Stapling": each filter the client turned on, as its chip or panel says it. */
export function activeFilterNames(filters: MapFilters): string[] {
  const names: string[] = [];
  if (filters.verified) names.push("Verified");
  if (filters.openNow) names.push("Open now");
  if (filters.topShops) names.push("Top shops");
  if (filters.printerType === "shop") names.push("Shops only");
  if (filters.printerType === "home") names.push("Home printers only");
  if (filters.minMinor != null || filters.maxMinor != null) names.push("Price");
  for (const service of filters.services) names.push(SERVICE_OPTIONS.find((option) => option.value === service)?.label ?? service);
  for (const method of filters.payments) names.push(PAYMENT_OPTIONS.find((option) => option.value === method)?.label ?? method);
  return names;
}

/** "Verified hides every printer." / "Verified and Open now hide every printer." */
export function filtersHideAllLine(filters: MapFilters): string {
  const names = activeFilterNames(filters);
  if (!names.length) return "";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} ${names.length === 1 ? "hides" : "hide"} every printer that can take this.`;
}

/** The number on the Filters button: one per thing the client narrowed. */
export function activeFilterCount(filters: MapFilters): number {
  return (
    Number(filters.verified)
    + Number(filters.openNow)
    + Number(filters.topShops)
    + Number(filters.printerType !== "any")
    + Number(filters.minMinor != null || filters.maxMinor != null)
    + filters.services.length
    + filters.payments.length
  );
}

/** What the client pays for this order here: the quote's own total, never a sum. */
export function cardTotal(card: ExpressShop): number | null {
  const value = card.price?.totalMinor ?? card.quote?.totalMinor ?? null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function cardPerPage(card: ExpressShop): number | null {
  const value = card.price?.perPageMinor;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function priceOn(card: ExpressShop, basis: PriceBasis): number | null {
  return basis === "total" ? cardTotal(card) : cardPerPage(card);
}

export function isOpenPrinter(card: ExpressShop): boolean {
  // An Ask price pin is never selectable for instant checkout; whether it is open is its own open state (gridgo-api#530).
  return (card.selectable !== false || isAskPrice(card)) && card.isOpenNow !== false && card.openStatus !== "closed";
}

export const isVerifiedPrinter = (card: Pick<ExpressShop, "verificationLevel" | "verified">): boolean =>
  card.verificationLevel === "verified" || (card.verificationLevel == null && card.verified === true);

const isVerified = isVerifiedPrinter;

/**
 * A shop closed only by its weekly hours or a closed day, priced like an open
 * shop behind the `closedShopPrice` switch (gridgo-api#597, PR #618). Shows
 * its greyed total with a moon on the pin and card; never selectable for
 * instant Express checkout.
 */
export function isClosedPrice(card: Pick<ExpressShop, "closedPrice" | "unavailableReason">): boolean {
  return card.closedPrice === true && card.unavailableReason === "closed_hours";
}

/**
 * A shop GRIDGO lists only so the map is never empty: approved and live, but
 * unable to take this Express job (gridgo-client#498). It is greyed, never
 * priced or picked, and offers the regular way to order instead.
 */
export function isExpressUnavailable(card: Pick<ExpressShop, "expressAvailable" | "askPrice">): boolean {
  return card.expressAvailable === false && !isAskPrice(card);
}

/**
 * Ask price (gridgo-api#530): an approved, open shop with no live rate for
 * this print. GRIDGO sends it only while Ask price is switched on, so the
 * pin is the whole switch. Never priced, never sent through Pay: the client
 * asks it, and the shop has a minute to enter its own prices.
 */
export function isAskPrice(card: Pick<ExpressShop, "askPrice">): boolean {
  return card.askPrice === true;
}

/** What an Ask price card's button says. */
export const ASK_THIS_SHOP = "Ask this shop";
/** What an Ask price pin says instead of a price: short, so it never covers a priced pin. */
export const ASK_PIN_LABEL = "Ask price";

/** Under the map's headline while priced printers are there too: the shops that can only be asked. */
export function askMoreLine(count: number): string | null {
  if (count < 1) return null;
  return `+${count} ${count === 1 ? "shop" : "shops"} you can ask for a price`;
}

/**
 * A shop that offers this print while the files are still being prepared
 * (gridgo-api#543): on the map at once, priced once the preview settles, and
 * never sent an order before then.
 */
export function isPricePending(card: Pick<ExpressShop, "pricePending">): boolean {
  return card.pricePending === true;
}

/** What a pending card says where its total goes. */
export const FINDING_PRICE = "Finding price…";

/**
 * A shop that says itself it is closed or paused. Greyed rows carry no
 * opening state of their own, so this is only ever an explicit closure.
 */
function saysClosed(card: Partial<Pick<ExpressShop, "isOpenNow" | "openStatus">>): boolean {
  return card.isOpenNow === false || card.openStatus === "closed" || card.openStatus === "paused";
}

/**
 * Delivery is not running, and the shop's own state is unknown (finding C12,
 * review of #568). On Deliver outside GRIDGO's hours gridgo-api answers
 * `closed_now` for a closed shop and for an open one alike, so the app says
 * only what is true of both: no delivery now. A shop that says itself it is
 * closed stays Closed, and that is checked first.
 */
export function deliveryOff(
  card: Pick<ExpressShop, "unavailableReason"> & Partial<Pick<ExpressShop, "isOpenNow" | "openStatus">>,
  pause: DeliveryPause | null,
): pause is DeliveryPause {
  return (
    pause != null &&
    (card.unavailableReason === "closed_now" || card.unavailableReason === "on_hold") &&
    !saysClosed(card)
  );
}

/**
 * "Delivery opens at 8:00 AM tomorrow.", or without a known time, that it is
 * not running now. With GRIDGO's hours not loaded, only that delivery is not
 * available right now: no time, no claim about why.
 */
export function deliveryPauseLine(pause: DeliveryPause): string {
  if (!pause.known) return "Delivery is not available right now.";
  return pause.opens ? `Delivery opens at ${pause.opens}.` : "Delivery is not running now.";
}

/** Pick up is not promised (no shop's pickup is known): the client is shown where to look. */
export const SWITCH_TO_PICKUP_LINE = "Switch to Pick up to see which shops can take it now.";

/** The pin label of a shop that cannot deliver while GRIDGO's delivery is not running. */
export const NO_DELIVERY_PIN_LABEL = "No delivery now";

/** The pin label when GRIDGO's hours are unknown: neither Closed nor No delivery is known. */
export const UNAVAILABLE_PIN_LABEL = "Unavailable now";

function pausedPinLabel(pause: DeliveryPause): string {
  return pause.known ? NO_DELIVERY_PIN_LABEL : UNAVAILABLE_PIN_LABEL;
}

const DAVAO_OFFSET_MS = 480 * 60_000;
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function davaoDayNumber(ms: number): number {
  const local = new Date(ms + DAVAO_OFFSET_MS);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) / 86_400_000;
}

/** The earliest payment time across priced choices, and the cheapest pickup at a counter. */
export type ExpressPaymentOpening = { qrOpensAt: string; counterMinor: number | null };

export function paymentOpening(shops: ExpressShop[], fulfilment: ExpressFulfilment): ExpressPaymentOpening | undefined {
  let qrOpensAt: string | undefined;
  let counterMinor: number | null = null;
  for (const shop of shops) {
    const amount = shop.quote?.downpaymentMinor ?? shop.quote?.totalMinor ?? shop.price?.totalMinor;
    if (!isOpenPrinter(shop) || isAskPrice(shop) || isExpressUnavailable(shop) || amount == null) continue;
    // One payable option is enough to keep Preview quiet. Never restore a
    // stale timestamp from the price when a fresh quote no longer has one.
    const opens = shop.quote ? shop.quote.qrOpensAt : shop.price?.qrOpensAt;
    if (!opens || !Number.isFinite(Date.parse(opens)) || amount <= 0) return;
    if (!qrOpensAt || Date.parse(opens) < Date.parse(qrOpensAt)) qrOpensAt = opens;
    if (fulfilment === "pickup" && !isHomePrinter(shop)) {
      counterMinor = Math.min(counterMinor ?? amount, amount);
    }
  }
  return qrOpensAt ? { qrOpensAt, counterMinor } : undefined;
}

/** Only format the server's next opening. No local calendar or amount rule for QR. */
export function expressPaymentLine(qrOpensAt: string, now: number): string | null {
  const at = Date.parse(qrOpensAt);
  if (!Number.isFinite(at) || at <= now) return null;
  const local = new Date(at + DAVAO_OFFSET_MS);
  const time = clockLabel(local.getUTCHours() * 60 + local.getUTCMinutes()).replace(":00 ", " ");
  const gap = davaoDayNumber(at) - davaoDayNumber(now);
  const day = gap === 0 ? "" : gap === 1 ? " tomorrow"
    : ` on ${DAY_SHORT[local.getUTCDay()]}, ${MONTH_SHORT[local.getUTCMonth()]} ${local.getUTCDate()}`;
  return `Orders this size can be paid from ${time}${day}.`;
}

/**
 * "Closed today · Opens Mon 8:00 AM" for a shop closed by its weekly hours or
 * a closed day (gridgo-api#597, Knock decision Q4). Uses Davao time (+08:00).
 * Falls back to "Closed now" when no future opening timestamp is sent.
 */
export function closedHoursLine(
  card: Pick<ExpressShop, "nextOpeningAt" | "hours">,
  now: Date = new Date(),
): string {
  const raw = card.nextOpeningAt ?? card.hours?.nextOpeningAt ?? null;
  if (!raw) return "Closed now";
  const atMs = Date.parse(raw);
  const nowMs = now.getTime();
  if (!Number.isFinite(atMs) || atMs <= nowMs) return "Closed now";
  const local = new Date(atMs + DAVAO_OFFSET_MS);
  const clock = clockLabel(local.getUTCHours() * 60 + local.getUTCMinutes());
  const gap = davaoDayNumber(atMs) - davaoDayNumber(nowMs);
  if (gap <= 0) return `Closed now · Opens ${clock}`;
  const day = DAY_SHORT[local.getUTCDay()];
  if (gap < 7) return `Closed today · Opens ${day} ${clock}`;
  return `Closed today · Opens ${day}, ${MONTH_SHORT[local.getUTCMonth()]} ${local.getUTCDate()}, ${clock}`;
}

type GreyedCard = Pick<ExpressShop, "unavailableReason"> &
  Partial<Pick<ExpressShop, "isOpenNow" | "openStatus" | "closedPrice" | "price" | "quote" | "pricePending" | "nextOpeningAt" | "hours">>;

/**
 * The one plain line a greyed shop's card says. `pause` is GRIDGO's delivery
 * not running, given only on a Deliver read (`deliveryPause`).
 */
export function unavailableWords(card: GreyedCard, pause: DeliveryPause | null = null, now: Date = new Date()): string {
  if (card.unavailableReason === "closed_hours") return closedHoursLine(card, now);
  if (deliveryOff(card, pause)) return `${deliveryPauseLine(pause)} ${SWITCH_TO_PICKUP_LINE}`;
  switch (card.unavailableReason) {
    case "express_off":
      return "Not taking Express orders right now";
    case "product_not_offered":
      return "Doesn't print this through Express";
    case "closed_now":
      // A closed card that says when it opens (Knock's closed-card facts,
      // gridgo-api#583 S7) reads like a closed-for-hours one (CEO answer Q4).
      return card.nextOpeningAt || card.hours?.nextOpeningAt ? closedHoursLine(card, now) : "Closed now";
    case "on_hold":
      return "Closed now";
    case "too_far_for_delivery":
      return "Too far to deliver to you";
    default:
      return "Can't take this Express order right now";
  }
}

/** What a greyed shop's pin says instead of a total. */
export function unavailablePinLabel(card: GreyedCard, pause: DeliveryPause | null = null): string {
  if (isClosedPrice(card)) {
    const total = cardTotal(card as ExpressShop);
    if (total != null) return pinPesos(total);
    return isPricePending(card) ? FINDING_PRICE : "Closed";
  }
  if (deliveryOff(card, pause)) return pausedPinLabel(pause);
  switch (card.unavailableReason) {
    case "closed_now":
    case "closed_hours":
    case "on_hold":
      return "Closed";
    case "too_far_for_delivery":
      return "Too far";
    default:
      return "No Express";
  }
}

/** The bottom bar when only Ask price shops can take the job. */
export function askFootLine(count: number): string {
  return count === 1
    ? "1 shop prints this but has no price yet. Tap its pin to ask it."
    : `${count} shops print this but have no price yet. Tap a pin to ask one.`;
}

/**
 * The bottom bar when no printer can take the job but greyed shops are on the
 * map. On Deliver while GRIDGO's delivery is not running, that is the reason:
 * when it opens, and, where the client may still change how it is got, an
 * invitation to look at Pick up. Pick up itself is never promised.
 */
export function unavailableFootLine(count: number, pause: DeliveryPause | null = null, canSwitch = true): string {
  if (pause) return canSwitch ? `${deliveryPauseLine(pause)} ${SWITCH_TO_PICKUP_LINE}` : deliveryPauseLine(pause);
  return count === 1
    ? "1 shop found. Check its availability or try a regular order."
    : `${count} shops found. Check availability or try a regular order.`;
}

/** True when an unavailable shop is closed (hours, on hold, legacy closed_now, or explicit closed status). */
export function isClosedUnavailable(
  card: Pick<ExpressShop, "unavailableReason" | "isOpenNow" | "openStatus">,
): boolean {
  return (
    card.unavailableReason === "closed_now" ||
    card.unavailableReason === "closed_hours" ||
    card.unavailableReason === "on_hold" ||
    saysClosed(card)
  );
}

/** True when every shop on the map is closed right now (for example at night). */
export function allShopsClosed(
  cards: Pick<ExpressShop, "unavailableReason" | "isOpenNow" | "openStatus">[],
): boolean {
  return cards.length > 0 && cards.every(isClosedUnavailable);
}

/**
 * The earliest future opening time among closed shops when GRIDGO includes
 * `nextOpeningAt` (or `hours.nextOpeningAt`) on the cards; null when none carry it.
 */
export function earliestOpeningLabel(
  cards: Pick<ExpressShop, "nextOpeningAt" | "hours">[],
  now: Date = new Date(),
): string | null {
  let soonestIso: string | null = null;
  let soonestMs = Number.POSITIVE_INFINITY;
  const nowMs = now.getTime();
  for (const card of cards) {
    const raw = card.nextOpeningAt ?? card.hours?.nextOpeningAt ?? null;
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms) || ms <= nowMs) continue;
    if (ms < soonestMs) {
      soonestMs = ms;
      soonestIso = raw;
    }
  }
  return soonestIso ? reviewMoment(soonestIso, now) : null;
}

/**
 * Honest bottom-bar and sheet copy whenever no shop can take an Express job now:
 * preserves GRIDGO's delivery-pause wording, names closed shops (and the first
 * opening when the server provides it), and directs the client to the regular flow.
 */
export function noShopNotice(input: {
  greyed: Pick<ExpressShop, "unavailableReason" | "isOpenNow" | "openStatus" | "nextOpeningAt" | "hours">[];
  pause: DeliveryPause | null;
  canSwitch: boolean;
  now?: Date;
}): { title: string; body: string } {
  if (input.greyed.length > 0) {
    if (input.pause) {
      return {
        title: "Express unavailable",
        body: unavailableFootLine(input.greyed.length, input.pause, input.canSwitch),
      };
    }
    if (allShopsClosed(input.greyed)) {
      const firstOpens = earliestOpeningLabel(input.greyed, input.now);
      return {
        title: "Nearby shops are closed",
        body: firstOpens
          ? `First shop opens ${firstOpens}. Order the regular way to schedule it.`
          : "No shop near you is open for Express right now. Order the regular way to schedule it.",
      };
    }
    return {
      title: "Express unavailable",
      body: unavailableFootLine(input.greyed.length, null, input.canSwitch),
    };
  }
  return {
    title: "No printer can take these files right now",
    body: input.canSwitch ? "Try Pick up, or try again in a little while." : "Try again in a little while.",
  };
}

export type PanelAction = {
  mode: "searching" | "show" | "regular" | "close" | "empty_filters";
  label: string;
  disabled: boolean;
};

/**
 * Primary button rule for Sort and Filters sheets:
 * - While searching (`!settled`), keep PR #547's uncounted "Show print shops" / "Show printers".
 * - When printers match, show the live positive count.
 * - Never say "Show 0 printers" or "Show 0 print shops".
 */
export function panelActionState(input: {
  kind: "sort" | "filters";
  settled: boolean;
  totalAvailable: number;
  matchingCount: number;
  hasActiveFilters: boolean;
  canOrderRegular: boolean;
}): PanelAction {
  if (!input.settled) {
    return {
      mode: "searching",
      label: input.kind === "sort" ? "Show print shops" : "Show printers",
      disabled: false,
    };
  }
  if (input.matchingCount > 0) {
    const label =
      input.kind === "sort"
        ? `Show ${input.matchingCount} print ${input.matchingCount === 1 ? "shop" : "shops"}`
        : `Show ${input.matchingCount} ${input.matchingCount === 1 ? "printer" : "printers"}`;
    return { mode: "show", label, disabled: false };
  }
  if (input.totalAvailable === 0) {
    return input.canOrderRegular
      ? { mode: "regular", label: "Order the regular way", disabled: false }
      : { mode: "close", label: "Back to map", disabled: false };
  }
  if (input.kind === "filters" && input.hasActiveFilters) {
    return { mode: "empty_filters", label: "No matching printers", disabled: true };
  }
  return { mode: "close", label: "Back to map", disabled: false };
}

/** A3 and Plans are shops only: home printers do documents. */
export function forPaper(cards: ExpressShop[], shopPrices: boolean): ExpressShop[] {
  return shopPrices ? cards.filter((card) => !isHomePrinter(card)) : cards;
}

/**
 * Cards in a sort's order, for a list GRIDGO did not sort itself (the
 * order-scoped map after a price discussion). Unknown figures go last.
 * Open shops always sort first and alone decide the sort order; closed and
 * closed-price shops stay behind them in their existing order (gridgo-api#597).
 */
export function sortShops(cards: ExpressShop[], sort: MapSort): ExpressShop[] {
  const last = Number.POSITIVE_INFINITY;
  const key = (card: ExpressShop): number => {
    switch (sort) {
      case "cheapest":
        return cardTotal(card) ?? last;
      case "top_rated":
        return card.rating ? -card.rating.average : last;
      case "fewest_jobs":
        return Number.isFinite(card.jobsAhead) ? card.jobsAhead : last;
      case "ready_soonest": {
        const at = card.readyAt ? Date.parse(card.readyAt) : NaN;
        return Number.isNaN(at) ? last : at;
      }
      default:
        return Number.isFinite(card.distanceMeters) ? card.distanceMeters : last;
    }
  };
  const open: ExpressShop[] = [];
  const closed: ExpressShop[] = [];
  for (const card of cards) {
    if (isOpenPrinter(card) && !isClosedPrice(card)) open.push(card);
    else closed.push(card);
  }
  const sortedOpen = open
    .map((card, index) => ({ card, index, value: key(card) }))
    .sort((a, b) => (a.value === b.value ? a.index - b.index : a.value < b.value ? -1 : 1))
    .map((row) => row.card);
  return [...sortedOpen, ...closed];
}

/** The printers the filters keep, in the server's order. */
export function applyFilters(cards: ExpressShop[], filters: MapFilters): ExpressShop[] {
  return cards.filter((card) => {
    if (filters.verified && !isVerified(card)) return false;
    if (filters.openNow && !isOpenPrinter(card)) return false;
    if (filters.topShops && !card.topShop) return false;
    if (filters.printerType === "shop" && isHomePrinter(card)) return false;
    if (filters.printerType === "home" && !isHomePrinter(card)) return false;
    // A price range cannot judge a card still finding its price: it stays until priced.
    if ((filters.minMinor != null || filters.maxMinor != null) && !isPricePending(card)) {
      const price = priceOn(card, filters.priceBasis);
      if (price == null) return false;
      if (filters.minMinor != null && price < filters.minMinor) return false;
      if (filters.maxMinor != null && price > filters.maxMinor) return false;
    }
    if (filters.services.some((service) => !(card.services ?? []).includes(service))) return false;
    if (filters.payments.some((method) => !(card.paymentMethods ?? []).includes(method))) return false;
    return true;
  });
}

/** How many printers have each choice, counted on the cards before any filter. */
export function filterCounts(cards: ExpressShop[]) {
  const count = (test: (card: ExpressShop) => boolean) => cards.filter(test).length;
  return {
    verified: count(isVerified),
    openNow: count(isOpenPrinter),
    topShops: count((card) => card.topShop === true),
    shop: count((card) => !isHomePrinter(card)),
    home: count(isHomePrinter),
    services: Object.fromEntries(
      SERVICE_OPTIONS.map((option) => [option.value, count((card) => (card.services ?? []).includes(option.value))]),
    ) as Record<string, number>,
    payments: Object.fromEntries(
      PAYMENT_OPTIONS.map((option) => [option.value, count((card) => (card.paymentMethods ?? []).includes(option.value))]),
    ) as Record<string, number>,
  };
}

export type PriceBucket = { fromMinor: number; toMinor: number; count: number };
const PRICE_BUCKETS = 10;

/** The Price filter's histogram over the cards' own prices, the way gridgo-api buckets them. */
export function priceHistogram(cards: ExpressShop[], basis: PriceBasis): { minMinor: number; maxMinor: number; buckets: PriceBucket[] } | null {
  const values = cards.map((card) => priceOn(card, basis)).filter((value): value is number => value != null);
  if (!values.length) return null;
  const minMinor = Math.min(...values);
  const maxMinor = Math.max(...values);
  const width = Math.max(1, Math.ceil((maxMinor - minMinor + 1) / PRICE_BUCKETS));
  const buckets: PriceBucket[] = [];
  for (let from = minMinor; from <= maxMinor; from += width) {
    buckets.push({ fromMinor: from, toMinor: Math.min(from + width - 1, maxMinor), count: 0 });
  }
  for (const value of values) buckets[Math.floor((value - minMinor) / width)].count += 1;
  return { minMinor, maxMinor, buckets };
}

/** "₱29" for whole pesos, "₱43.50" otherwise: what fits on a pin. */
export function pinPesos(minor: number): string {
  const full = formatPhp(minor);
  return minor % 100 === 0 ? full.replace(/\.00$/, "") : full;
}

/** GRIDGO's Deliver minimum, until the shops read says its own (`expressDeliveryMinimumMinor`). */
export const DELIVERY_MINIMUM_MINOR = 5_000;

/**
 * An open shop GRIDGO priced but will not deliver from: this order's printing
 * is under the Deliver minimum (gridgo-client#574). Read only from the card
 * GRIDGO sent; a pending card (`deliveryMinimumMet: null`) cannot know yet.
 */
export function isUnderDeliveryMinimum(card: ExpressShop): boolean {
  if (saysClosed(card)) return false;
  return card.unavailabilityReason === "express_delivery_minimum_not_met" || card.deliveryMinimumMet === false;
}

/** How many of these printers can deliver: a shop under the minimum cannot. */
export function deliveringCount(cards: ExpressShop[], fulfilment: ExpressFulfilment): number {
  return fulfilment === "delivery" ? cards.filter((card) => !isUnderDeliveryMinimum(card)).length : cards.length;
}

/** "Delivery needs ₱50 of printing": the minimum as GRIDGO sends it. */
export function deliveryMinimumWords(minimumMinor: number): string {
  return `Delivery needs ${pinPesos(minimumMinor)} of printing`;
}

/** The ways on from under the minimum, both already on the map. */
export const MINIMUM_WAYS_LINE = "Add pages, or pick it up. Pick up has no minimum.";

/** Printing plus the GRIDGO fee, without delivery: what the Deliver minimum is measured on. */
export function cardPrinting(card: ExpressShop): number | null {
  const value = card.quote?.clientItemSubtotalMinor;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * True when Deliver cannot take this order anywhere: GRIDGO put every printer
 * that priced it under the minimum. GRIDGO measures the shop's printing before
 * its fee, so the app takes each card's verdict rather than sum its own.
 * Pick up has no minimum.
 */
export function underDeliveryMinimum(cards: ExpressShop[], fulfilment: ExpressFulfilment): boolean {
  if (fulfilment !== "delivery") return false;
  const priced = cards.filter((card) => cardPrinting(card) != null);
  return priced.length > 0 && priced.every(isUnderDeliveryMinimum);
}

/**
 * "Your printing is ₱12 (3 pages)." — the lowest printing any printer quoted,
 * before GRIDGO's fee: what the minimum is measured on. A quote that sends no
 * such figure has only the one with the fee inside, said as "Your order is".
 * Either is said only when it is itself under the minimum; otherwise it would
 * contradict the headline above it.
 */
export function minimumPanelLine(cards: ExpressShop[], pages: number | null, minimumMinor: number): string {
  const priced = cards.filter((card) => cardPrinting(card) != null);
  // The shop's price is on the cards only beside a fee (`expressShowsServiceFee`).
  const own = priced.map((card) => (expressShowsServiceFee(card.quote?.gridgoFeeMinor) ? card.quote?.printingMinor : null));
  const before = own.every((value): value is number => typeof value === "number" && Number.isFinite(value)) ? own : null;
  const figures = before ?? priced.map((card) => cardPrinting(card) as number);
  const lowest = figures.length ? Math.min(...figures) : null;
  const pagesWords = pages ? ` (${pages} ${pages === 1 ? "page" : "pages"})` : "";
  const order = lowest != null && lowest < minimumMinor ? `Your ${before ? "printing" : "order"} is ${pinPesos(lowest)}${pagesWords}. ` : "";
  return `${order}${MINIMUM_WAYS_LINE}`;
}

/** One printer as the map page draws it. */
export type PrinterPin = {
  id: string;
  kind: "shop" | "home";
  /** A shop's own pin, or the centre of a home printer's barangay. Never a home. */
  lat: number;
  lng: number;
  /** The total ("₱43.50"), "₱50 min" under the Deliver minimum, or "Closed". */
  label: string;
  /** The total the label shows, in minor units; null when the label shows no total. A group reads its lowest. */
  priceMinor?: number | null;
  open: boolean;
  verified: boolean;
  selected: boolean;
  /** A home printer's barangay, drawn under its circle. */
  area: string | null;
  /** Spoken by a screen reader and the pin's tooltip. */
  title: string;
  /** The shop's name, or "Home printer in <barangay>": what a list of a building's shops shows. */
  name?: string;
  /** A greyed shop that cannot take this Express job (gridgo-client#498). */
  unavailable?: boolean;
  /** Closed for its hours, showing its greyed Express total with a moon (gridgo-api#597). */
  closedPrice?: boolean;
  /** Location-only pins cannot open a file-specific offer. */
  locationOnly?: boolean;
  /** A shop with no price yet (gridgo-api#530): a quieter pin, drawn under the priced ones. */
  ask?: boolean;
};

export function directoryPins(
  rows: ExpressPrinterLocation[],
  areas: Record<string, GeoPoint | null | undefined>,
  pause: DeliveryPause | null = null,
): PrinterPin[] {
  const pins: PrinterPin[] = [];
  for (const row of rows) {
    if (row.printerType !== "shop" && row.printerType !== "home") continue;
    const home = isHomePrinter(row);
    const area = home && row.barangay ? homeArea(row) : null;
    const point = home ? (area ? areas[area] : null) : row.location;
    if (!isGeoPoint(point)) continue;
    const open = row.availability === "open";
    const label = open ? "Checking…" : unavailablePinLabel({ unavailableReason: row.availability }, pause);
    const name = home ? `Home printer in ${area}` : row.name;
    pins.push({
      id: row.supplierId, kind: row.printerType, lat: point.lat, lng: point.lng,
      area, open, label, name, title: `${name}, ${label}`,
      selected: false, verified: false, unavailable: !open, locationOnly: true,
    });
  }
  return pins;
}

/** The pins: shops at their own place, homes over their barangay (when it could be placed). */
export function printerPins(
  cards: ExpressShop[],
  input: {
    selectedId: string | null;
    areas: Record<string, GeoPoint | null | undefined>;
    minimumMinor: number | null;
    /** GRIDGO's Deliver minimum: what a shop under it shows instead of Closed (gridgo-client#574). */
    deliveryMinimumMinor?: number | null;
    /** GRIDGO's delivery not running, on a Deliver read (`deliveryPause`). */
    pause?: DeliveryPause | null;
  },
): PrinterPin[] {
  const pause = input.pause ?? null;
  const pins: PrinterPin[] = [];
  for (const card of cards) {
    const home = isHomePrinter(card);
    const area = home ? homeArea(card) : null;
    const point = home ? (area ? input.areas[area] : null) : card.location;
    if (!isGeoPoint(point)) continue;
    if (isAskPrice(card)) {
      // No price exists yet, so the pin never shows one.
      const open = isOpenPrinter({ ...card, selectable: true });
      pins.push({
        id: card.supplierId,
        kind: home ? "home" : "shop",
        lat: point.lat,
        lng: point.lng,
        label: open ? ASK_PIN_LABEL : "Closed",
        open,
        ask: true,
        verified: isVerified(card),
        selected: card.supplierId === input.selectedId,
        area,
        name: home ? `Home printer in ${area}` : card.name,
        title: `${home ? `Home printer in ${area}` : card.name}, ${open ? "no price yet. Ask this shop for its price" : "closed"}`,
      });
      continue;
    }
    if (isClosedPrice(card)) {
      const total = cardTotal(card);
      const label = total != null ? pinPesos(total) : isPricePending(card) ? FINDING_PRICE : "Closed";
      const name = home ? `Home printer in ${area}` : card.name;
      const hoursLine = closedHoursLine(card);
      pins.push({
        id: card.supplierId,
        kind: home ? "home" : "shop",
        lat: point.lat,
        lng: point.lng,
        label,
        priceMinor: null,
        open: false,
        closedPrice: true,
        verified: isVerified(card),
        selected: card.supplierId === input.selectedId,
        area,
        name,
        title: [name, label, hoursLine].filter(Boolean).join(", "),
      });
      continue;
    }
    if (isExpressUnavailable(card)) {
      const why = unavailablePinLabel(card, pause);
      pins.push({
        id: card.supplierId,
        kind: home ? "home" : "shop",
        lat: point.lat,
        lng: point.lng,
        label: why,
        open: false,
        verified: false,
        selected: card.supplierId === input.selectedId,
        area,
        name: home ? `Home printer in ${area}` : card.name,
        title: `${home ? `Home printer in ${area}` : card.name}, can't take this Express order. ${unavailableWords(card, pause).replace(/\.$/, "")}.`,
        unavailable: true,
      });
      continue;
    }
    const underMinimum = (input.deliveryMinimumMinor ?? input.minimumMinor) ?? null;
    if (underMinimum != null && isUnderDeliveryMinimum(card)) {
      // Open, priced, but under the Deliver minimum: never Closed (gridgo-client#574).
      const name = home ? `Home printer in ${area}` : card.name;
      pins.push({
        id: card.supplierId,
        kind: home ? "home" : "shop",
        lat: point.lat,
        lng: point.lng,
        label: `${pinPesos(underMinimum)} min`,
        priceMinor: null,
        open: false,
        verified: isVerified(card),
        selected: card.supplierId === input.selectedId,
        area,
        name,
        title: `${name}, ${deliveryMinimumWords(underMinimum).toLowerCase()}`,
      });
      continue;
    }
    const open = isOpenPrinter(card);
    const total = cardTotal(card);
    // Not selectable on Deliver while GRIDGO's delivery is not running: no delivery now,
    // unless the shop says itself it is closed (C12).
    const deliveryOnly = !open && pause != null && !saysClosed(card);
    const label = !open
      ? deliveryOnly && pause ? pausedPinLabel(pause) : "Closed"
      : input.minimumMinor != null
        ? `${pinPesos(input.minimumMinor)} min`
        : total != null
          ? pinPesos(total)
          : isPricePending(card)
            ? FINDING_PRICE
            : "";
    pins.push({
      id: card.supplierId,
      kind: home ? "home" : "shop",
      lat: point.lat,
      lng: point.lng,
      label,
      priceMinor: open && input.minimumMinor == null && total != null ? total : null,
      open,
      verified: isVerified(card),
      selected: card.supplierId === input.selectedId,
      area,
      name: home ? `Home printer in ${area}` : card.name,
      title: [home ? `Home printer in ${area}` : card.name, open ? label : deliveryOnly && pause ? `${pausedPinLabel(pause).toLowerCase()}. ${deliveryPauseLine(pause)}` : "closed"].filter(Boolean).join(", "),
    });
  }
  return pins;
}

/** One row of the list a too-big same-building group opens: what that shop's own pin says. */
export type GroupListRow = { id: string; name: string; line: string };

/**
 * The shops of a group too big to fan out, in pin order: name, the pin's own
 * label, and whether it is open. Nothing the pins do not already say.
 */
export function groupListRows(pins: PrinterPin[], ids: string[]): GroupListRow[] {
  const rows: GroupListRow[] = [];
  for (const id of ids) {
    const pin = pins.find((row) => row.id === id);
    if (!pin || pin.locationOnly) continue;
    const state = pin.open ? "Open" : pin.label === "Closed" || pin.closedPrice ? "Closed" : "Not available";
    const line = pin.label && pin.label !== state ? `${pin.label} · ${state}` : state;
    rows.push({ id, name: pin.name || pin.title.split(",")[0], line });
  }
  return rows;
}

/** "Brgy. Sample Heights": a home printer's barangay as the map and its card say it. */
export function homeArea(card: Pick<ExpressShop, "name" | "barangay">): string | null {
  const raw = (card.barangay ?? card.name ?? "").trim();
  if (!raw) return null;
  return /^(brgy\.?|barangay)\s/i.test(raw) ? raw.replace(/^(brgy\.?|barangay)\s+/i, "Brgy. ") : `Brgy. ${raw}`;
}

/** The barangays the map needs placed, once each. */
export function homeAreas(cards: Pick<ExpressShop, "printerType" | "name" | "barangay">[]): string[] {
  return [...new Set(cards.filter(isHomePrinter).map(homeArea).filter((name): name is string => Boolean(name)))];
}

/** What the shops price themselves on this order: "A3", "plans", or both. */
export function shopPricedWhat(prints: Pick<ExpressPrint, "paper" | "product">[]): string {
  const a3 = prints.some((print) => print.product !== "plans" && print.paper === "a3");
  const plans = prints.some((print) => print.product === "plans");
  return a3 && plans ? "A3 and plans" : plans ? "plans" : "A3";
}

/** One file's colour as the map says it: the whole-file choice, or under the per-page flow its colour mode or plan type. */
function colourWord(print: OrderLinePrint, perPage: boolean, shopPrices: boolean): string {
  if (perPage && print.product === "plans") return planTypeLabel(print.planType ?? "whiteprint");
  if (perPage) return print.colourMode === "all_bw" ? "B&W" : "Colour by page";
  return print.colour === "colour" ? (shopPrices ? "colour" : "Colour") : "B&W";
}

// Both draft settings and the server's frozen order projection use this summary.
type OrderLinePrint = {
  paper: string;
  colour: string;
  product?: string;
  colourMode?: string | null;
} & Partial<Pick<ExpressPrint, "planType" | "planSize">>;

/** "12 pages · A4 · B&W", "2 sheets · A3 · colour"; per page, "12 pages · A4 · Colour by page", "1 page · 24×36 in · Blue paper". */
export function orderLine(prints: OrderLinePrint[], pages: number | null, shopPrices: boolean, perPage = false): string {
  const paperOf = (print: OrderLinePrint) =>
    perPage && print.product === "plans" && print.planSize
      ? planSizeLabel(print.planSize)
      : ({ a4: "A4", short: "Short", long: "Long", a3: "A3" } as Record<string, string>)[print.paper] ?? print.paper;
  const papers = [...new Set(prints.map(paperOf))];
  const paper = papers.length === 1 ? papers[0] : "Mixed paper";
  const colours = [...new Set(prints.map((print) => colourWord(print, perPage, shopPrices)))];
  const colour = colours.length === 1 ? colours[0] : "B&W + colour";
  const plansOnly = perPage && prints.every((print) => print.product === "plans");
  const unit = shopPrices && !plansOnly ? "sheet" : "page";
  const count = pages ? `${pages} ${unit}${pages === 1 ? "" : "s"}` : null;
  return [count, paper, colour].filter(Boolean).join(" · ");
}

/** Printed pages for this order, as GRIDGO counted them on any priced card. */
export function orderPages(cards: ExpressShop[]): number | null {
  const pages = cards.find((card) => typeof card.price?.printedPages === "number")?.price?.printedPages;
  return typeof pages === "number" && pages > 0 ? pages : null;
}

/** The bottom bar's headline. */
export function mapTitle(count: number, fulfilment: ExpressFulfilment, shopPrices: boolean, what = "A3", pricesPending = false): string {
  // While the files are prepared the shops are listed first and priced after.
  const pending = pricesPending ? "finding prices…" : null;
  if (shopPrices) return `${count} ${count === 1 ? "shop prints" : "shops print"} ${what} · ${pending ?? "prices are your total"}`;
  if (fulfilment === "delivery") return `${count} ${count === 1 ? "printer delivers" : "printers deliver"} to you · ${pending ?? "totals include delivery"}`;
  const printers = `${count} ${count === 1 ? "printer" : "printers"}`;
  return pending ? `${printers} near you · ${pending}` : `${printers} available`;
}

/**
 * The bottom bar's headline while the read for this place has not answered
 * (gridgo-client#546): what the map is looking for, never a count.
 */
export function searchingTitle(fulfilment: ExpressFulfilment, shopPrices: boolean, what = "A3", again = false): string {
  // Read again for the same place (back from Pay, Try again): the list it keeps is being updated.
  const verb = again ? "Updating" : "Looking for";
  if (shopPrices) return `${verb} shops that print ${what}…`;
  if (fulfilment === "delivery") return `${verb} printers that deliver to you…`;
  return `${verb} printers near you…`;
}

/** "GRIDGO adds 20% (min ₱5)", from the fee rule a quote carries; null when it carries none. */
export function feeRuleWords(cards: ExpressShop[]): string | null {
  // Only a quote that charges a fee names its rule: "GRIDGO adds 0%" beside
  // zero-fee totals said a charge nobody pays (7AF18935).
  const rule = cards
    .filter((card) => (card.quote?.gridgoFeeMinor ?? 0) > 0)
    .map((card) => card.quote?.gridgoFeeRule)
    .find((value) => value != null);
  return expressFeeRuleWords(rule);
}

export function expressFeeRuleWords(rule?: Omit<ExpressFeeRule, "applied"> | null): string | null {
  if (!rule || typeof rule.rateBasisPoints !== "number" || typeof rule.minimumMinor !== "number") return null;
  // No rate and no minimum: the fee is the rounding alone (₱25.10 → ₱25.50),
  // so "adds 0% (min ₱0)" would describe a charge of nothing (7AF18935 second review).
  if (rule.rateBasisPoints === 0 && rule.minimumMinor === 0) {
    const step = rule.roundTotalUpToMinor;
    return typeof step === "number" && step > 0 ? `GRIDGO rounds the total up to the next ${pinPesos(step)}` : null;
  }
  // The configured precision, not one decimal: 1 bps is 0.01%, never "0.0%".
  return `GRIDGO adds ${formatServiceFeeRate(rule.rateBasisPoints)} (min ${pinPesos(rule.minimumMinor)})`;
}

/** The bottom bar's small print. */
export function mapDetail(input: {
  hasHome: boolean;
  order: string;
  fulfilment: ExpressFulfilment;
  placeLabel: string | null;
  shopPrices: boolean;
  /** "GRIDGO adds 20% (min ₱5)" from the quote's fee rule; null when there is none. */
  feeWords: string | null;
  /** The home printer's spot is revealed on acceptance (accept-first), else on payment. */
  revealedOn: "accept" | "payment";
  /** What the shops price themselves: "A3" unless the order has plans. */
  what?: string;
}): string {
  if (input.shopPrices) {
    const fee = input.feeWords ? `; ${input.feeWords}` : "";
    return `${input.order}. Each shop sets its own ${input.what ?? "A3"} price${fee}.`;
  }
  if (input.fulfilment === "delivery") {
    const to = input.placeLabel ? ` · to ${input.placeLabel}` : "";
    return `${input.order}${to}${input.hasHome ? ". Home printers show their barangay only." : ""}`;
  }
  if (!input.hasHome) return input.order;
  const after = input.revealedOn === "accept" ? "after they accept" : "after you pay";
  return `${input.order} · Home printers show their barangay. The exact spot appears ${after}.`;
}

const BADGE_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/**
 * "TOP SHOP · NOV" for a printer holding the Top Shop award (862A3564), else
 * null. The month is the one it was earned. Clients see only this badge,
 * never a rank or a score; a badge past its `validUntil` is not drawn.
 */
export function topShopLabel(card: Pick<ExpressShop, "topShopBadge">, now: Date = new Date()): string | null {
  const badge = card.topShopBadge;
  if (!badge || badge.type !== "top_shop") return null;
  const month = /^\d{4}-(\d{2})$/.exec(badge.month ?? "");
  const word = month ? BADGE_MONTHS[Number(month[1]) - 1] : undefined;
  if (!word) return null;
  const until = Date.parse(badge.validUntil);
  if (Number.isFinite(until) && now.getTime() >= until) return null;
  return `TOP SHOP · ${word}`;
}

/** Two letters for a shop with no logo: "Sample Print Hub" → "SP". */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const letters = words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[1][0]}`;
  return letters.toUpperCase();
}

/** "1 in line", "No line". GRIDGO's own queue (`jobsAhead`). */
export function lineWords(jobsAhead: number | null | undefined): string | null {
  if (jobsAhead == null || !Number.isFinite(jobsAhead) || jobsAhead < 0) return null;
  return jobsAhead === 0 ? "No line" : `${jobsAhead} in line`;
}

/** "ready in ~10 min", "ready now", or the clock time when it is over an hour off. */
export function readyWords(readyAt: string | null | undefined, now: Date = new Date()): string | null {
  if (!readyAt) return null;
  const at = Date.parse(readyAt);
  if (!Number.isFinite(at)) return null;
  const minutes = Math.ceil((at - now.getTime()) / 60_000);
  if (minutes <= 1) return "ready now";
  if (minutes < 60) return `ready in ~${minutes < 10 ? minutes : Math.ceil(minutes / 5) * 5} min`;
  const line = readyLine(readyAt, now);
  return line ? line.replace(/^Ready/, "ready") : null;
}

/** "3 min walk" for short pick-up walks only (under 1 km and at most 12 min); null farther away. */
export function walkWords(minutes: number | null | undefined, distanceMeters?: number | null): string | null {
  return pickupWalkWords({ fulfilment: "pickup", distanceMeters, walkingTimeMinutes: minutes });
}

/** "about 1 km": a home's distance is rounded up to 500 m by GRIDGO, so it is never said exactly. */
export function homeDistanceWords(meters: number | null | undefined): string | null {
  if (meters == null || !Number.isFinite(meters) || meters <= 0) return null;
  const rounded = Math.max(500, Math.ceil(meters / 500) * 500);
  if (rounded < 1000) return `about ${rounded} m`;
  const km = rounded / 1000;
  return `about ${Number.isInteger(km) ? km : km.toFixed(1)} km`;
}

/** The shop card's facts line: "250 m · 3 min walk · 1 in line · ready in ~10 min" (walk time under 1 km on pick-up only; queue and ready time hidden while closed). */
export function cardFacts(card: ExpressShop, fulfilment: ExpressFulfilment, now: Date = new Date()): string {
  const home = isHomePrinter(card);
  const closed = isClosedPrice(card) || saysClosed(card);
  const parts = home
    ? [homeArea(card), homeDistanceWords(card.distanceMeters), closed ? null : readyWords(card.readyAt, now)]
    : [
        shopDistance(card.distanceMeters),
        pickupWalkWords({ fulfilment, distanceMeters: card.distanceMeters, walkingTimeMinutes: card.walkingTimeMinutes }),
        closed ? null : lineWords(card.jobsAhead),
        closed ? null : readyWords(card.readyAt, now),
      ];
  return parts.filter(Boolean).join(" · ");
}

/** "₱43.50 total · ₱3/page" — the total and the shop's own page rate. */
export function cardPriceWords(card: ExpressShop, shopPrices: boolean): { total: string | null; perPage: string | null } {
  const total = cardTotal(card);
  const perPage = cardPerPage(card);
  const unit = shopPrices ? "sheet" : "page";
  return {
    total: total != null ? pinPesos(total) : null,
    perPage: perPage != null ? `${card.price?.perPageMixed ? "about " : ""}${pinPesos(perPage)}/${unit}` : null,
  };
}

/** What a tapped closed or busy printer says instead of Send order. */
export function closedWords(card: ExpressShop, fulfilment: ExpressFulfilment): string {
  if (card.openStatus === "closed" || card.isOpenNow === false) return "Closed now";
  if (fulfilment === "delivery" && isUnderDeliveryMinimum(card)) return "Under delivery minimum";
  return fulfilment === "delivery" ? "Can't deliver now" : "Too busy now";
}

/** How many printers the map's first view frames round the client. */
export const FRAMED_PRINTERS = 6;

/**
 * The printers the map frames when it opens: the nearest few that are on the
 * map. One far printer must not zoom the whole city out and pile the nearby
 * chips on top of each other; it is still there, a pan away.
 */
export function framedPrinterIds(cards: Pick<ExpressShop, "supplierId" | "distanceMeters">[], pins: PrinterPin[], limit = FRAMED_PRINTERS): string[] {
  const pinned = new Set(pins.map((pin) => pin.id));
  return cards
    .filter((card) => pinned.has(card.supplierId))
    .slice()
    .sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity))
    .slice(0, limit)
    .map((card) => card.supplierId);
}


/** Directory rows have public pin positions but no file-specific distances or eligibility yet. */
export function framedDirectoryIds(pins: PrinterPin[], place: GeoPoint | null): string[] {
  const open = pins.filter((pin) => pin.open);
  const candidates = open.length ? open : pins;
  const distances = candidates.map((pin) => ({
    supplierId: pin.id,
    distanceMeters: haversineMetres(place ?? DAVAO_DOWNTOWN, pin),
  }));
  return framedPrinterIds(distances, candidates);
}
