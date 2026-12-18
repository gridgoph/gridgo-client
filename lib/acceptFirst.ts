/**
 * Accept-first Express (report DCF1099B, gridgo-client#479; gridgo-api
 * `docs/EXPRESS_API.md#accept-first-express-send-accept-then-pay`).
 *
 * The client sends, the shop has a minute to accept, and only then does the
 * client pay. A refused request moves to the next shop on its own when the
 * price is the same or lower, and asks first when it is higher. This module
 * turns the order's projection into the one panel the client sees and the
 * words on it. The server decides every state; nothing here guesses one.
 */

import { askedPinCard, awaitingPrices } from "@/lib/askPrice";
import { serverClockKnown } from "@/lib/serverClock";
import type {
  ExpressMoney,
  ExpressOrder,
  ExpressPayOption,
  ExpressPrinterSort,
  ExpressRerouteCandidate,
  ExpressShop,
  ExpressShopExtras,
  Order,
} from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { pickupWalkWords, readyLine } from "@/lib/express";
import { expressSplit } from "@/lib/expressMoneySplit";
import { receiptKept, receiptRejection } from "@/lib/expressResend";
import { EXPRESS_SERVICE_FEE_LABEL, SERVICE_FEE_EXPLAINER } from "@/lib/serviceFee";

export type AcceptFirstStage =
  /** The first shop has its minute. */
  | "waiting"
  /** A refused request moved on its own, same price or cheaper (2.2). */
  | "rerouted"
  /** The next shop costs more: the client says yes or picks another (2.2.2). */
  | "price_check"
  /** Three shops asked; the client chooses what next (2.3). */
  | "exhausted"
  /** "Keep trying Nearby": GRIDGO checks again for five minutes. */
  | "retrying"
  /** The shop asked to discuss the price; its minute is paused for five (14BC3220). */
  | "discussing"
  /** No deal on the price: the client has a minute to say where it goes. */
  | "discussion_choice"
  /** No deal on the price, and the client picks the next shop on the map. */
  | "discussion_map"
  /** The shop accepted; the client has five minutes to choose how to pay (2.1). */
  | "pay"
  /** The payment window closed with nothing chosen. */
  | "pay_expired"
  /** A QR receipt over the limit, with GRIDGO (2.1.3). */
  | "checking_payment"
  /** A QR receipt under the limit: the shop prints while GRIDGO confirms (2.1.2). */
  | "printing_receipt"
  /** Operations rejected a receipt the shop had already started on: send a new one (gridgo-api#573). */
  | "resend_receipt"
  /** That new receipt is with GRIDGO. */
  | "resend_checking"
  /** The order closed before a new receipt was confirmed. */
  | "resend_closed"
  /** A receipt is kept for Operations to reconcile by hand (`payment.lateReceipt`): it outranks Pay and a cancellation. */
  | "receipt_kept"
  /** This attempt moved; the live one is `nextOrderId`. */
  | "follow"
  /** Anything later (printing, ready, picked up, cancelled): the order screen as before. */
  | "later";

const PAY_STATES = ["awaiting_initial_payment"];

export function isAcceptFirst(express: Pick<ExpressOrder, "acceptFlow"> | null | undefined): boolean {
  return express?.acceptFlow === 2;
}

/** Which panel an accept-first order is on right now. */
export function acceptFirstStage(
  order: Pick<Order, "state" | "expressOrder">,
  now: number,
  clockKnown: boolean = serverClockKnown(),
): AcceptFirstStage {
  const express = order.expressOrder;
  if (!express) return "later";
  // A receipt kept for Operations outranks everything, a moved attempt included: the client sees
  // GRIDGO has it before being taken anywhere (the same predicate as order details).
  if (receiptKept(order)) return "receipt_kept";
  // A replacement can reopen the map after acceptance or refund settlement.
  // Its current reroute takes priority over any superseded initial pay window.
  const replacement = express.fileReplacement;
  const unpricedResend = replacement?.latest?.shopAnswer === "no_shop_price" && !replacement.refund;
  if (unpricedResend || replacement?.refund?.status === "paid") {
    const reroute = express.reroute?.status;
    if (reroute === "discussion_choice") return "discussion_choice";
    if (reroute === "discussion_map") return "discussion_map";
    if (reroute === "moved" && express.request?.nextOrderId) return "follow";
  }
  if (!isAcceptFirst(express)) return "later";
  if (express.status === "moved" || (order.state === "cancelled" && express.reroute?.status === "moved")) {
    return express.request?.nextOrderId || express.reroute?.nextOrderId ? "follow" : "later";
  }
  // A receipt rejected after the shop started: the order keeps its state, the payment is owed again.
  const rejection = receiptRejection(order, now, clockKnown);
  if (rejection?.mode === "released") {
    return rejection.status === "send" ? "resend_receipt" : rejection.status === "checking" ? "resend_checking" : "resend_closed";
  }
  // The five minutes ran out: GRIDGO cancels the order, and it says so with this event.
  if (order.state === "cancelled" && (express.events ?? []).some((event) => event.state === "payment_expired")) return "pay_expired";
  if (order.state === "supplier_assigned") {
    const reroute = express.reroute?.status;
    if (reroute === "price_check") return "price_check";
    if (reroute === "exhausted") return "exhausted";
    if (reroute === "retrying") return "retrying";
    if (reroute === "discussion_choice") return "discussion_choice";
    if (reroute === "discussion_map") return "discussion_map";
    const discussion = express.priceMode === "fixed" ? null : express.priceDiscussion?.status;
    if (discussion === "discussing" || discussion === "price_sent") return "discussing";
    // An Ask price shop setting its prices waits on GRIDGO's minute on any
    // attempt: it never moves on by itself, and it has no price to compare (gridgo-api#530).
    if (awaitingPrices(order)) return "waiting";
    return (express.request?.attempt ?? 1) > 1 ? "rerouted" : "waiting";
  }
  if (PAY_STATES.includes(order.state) && express.payment?.status === "not_submitted") {
    const payBy = express.payBy ?? express.payment?.options?.payBy ?? null;
    // Only GRIDGO's own time may close the window; a phone clock that runs fast would hide Pay
    // from someone who still has minutes (review of #519). Unknown: GRIDGO's cancel says it.
    if (clockKnown && payBy && Date.parse(payBy) <= now) return "pay_expired";
    return express.payment?.options ? "pay" : "later";
  }
  if (order.state === "initial_payment_review") return "checking_payment";
  const receipt = express.payment?.release?.kind === "receipt_under_limit";
  if (receipt && express.payment?.status === "pending_confirmation" && ["accepted", "printing"].includes(express.status)) {
    return "printing_receipt";
  }
  return "later";
}

/** The header's title for a stage, exactly as the report's screens say it. */
export function stageTitle(stage: AcceptFirstStage, input: { shop: string; home: boolean; method: "cash_at_pickup" | "qr_ph" | null; compact?: boolean }): string {
  switch (stage) {
    case "waiting":
      return "Waiting for the shop";
    case "rerouted":
    case "price_check":
      return "Finding a shop";
    case "exhausted":
    case "retrying":
      return "No shop yet";
    case "discussing":
      return "Discussing price";
    case "discussion_choice":
    case "discussion_map":
      return "Finding a shop";
    case "pay":
      // A home printer has no shop name worth the header's room.
      if (input.home) return "Printer accepted";
      return input.method === "qr_ph" ? "Pay" : "Shop accepted";
    case "pay_expired":
      return "Time to pay ran out";
    case "checking_payment":
      // From text 1.3 the header has room for one word beside the back arrow, bolt and bell:
      // "Checking payment" ended in an ellipsis at 1.35 and 2.0 (dev-client-layout-20261218).
      // The panel's own heading says what is being checked.
      return input.compact ? "Checking" : "Checking payment";
    case "printing_receipt":
      return "Printing";
    case "resend_receipt":
      // Longer than "Checking payment", so it is cut at large text the same way.
      return input.compact ? "New receipt" : "Send a new receipt";
    case "resend_checking":
      return input.compact ? "Checking" : "Checking payment";
    case "resend_closed":
      return "Payment not confirmed";
    case "receipt_kept":
      return "Checking your receipt";
    default:
      return "Express order";
  }
}

/** Where the step line stands: Printer until the shop accepts, then Pay. */
export function stageStep(stage: AcceptFirstStage): "printer" | "pay" {
  return ["waiting", "rerouted", "price_check", "exhausted", "retrying", "discussing", "discussion_choice", "discussion_map"].includes(stage) ? "printer" : "pay";
}

/** What a countdown says while GRIDGO's time is unknown (a browser): no figure it cannot stand behind. */
export const CLOCK_CHECKING = "Checking…";

/** "0:42": minutes and seconds left, never below zero; "Checking…" without GRIDGO's time. */
export function clockLabel(until: string | null | undefined, now: number, clockKnown: boolean = serverClockKnown()): string | null {
  if (!until) return null;
  const left = Date.parse(until) - now;
  if (!Number.isFinite(left)) return null;
  if (!clockKnown) return CLOCK_CHECKING;
  const seconds = Math.max(0, Math.ceil(left / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** How much of the window is left, 0 to 1, for the countdown ring. */
export function clockFraction(until: string | null | undefined, windowSeconds: number, now: number, clockKnown: boolean = serverClockKnown()): number {
  if (!until || windowSeconds <= 0) return 0;
  // A full ring: nothing drains on a guessed clock.
  if (!clockKnown) return 1;
  const left = (Date.parse(until) - now) / 1000;
  if (!Number.isFinite(left)) return 0;
  return Math.min(1, Math.max(0, left / windowSeconds));
}

/** The shop's own word for distance, then its stars: "Nearby · ★ 4.8". */
export function shopFactsLine(facts: {
  zone?: string | null;
  rating?: { average: number; count: number } | null;
  extra?: string | null;
}): string {
  const stars = facts.rating && facts.rating.count >= 5 ? `★ ${facts.rating.average.toFixed(1)}` : null;
  return [facts.zone ?? null, stars, facts.extra ?? null].filter(Boolean).join(" · ");
}

/** "NEXT NEAREST" for the order the client sorted the map by. */
export function nextInSortLabel(sort: ExpressPrinterSort | string | null | undefined): string {
  switch (sort) {
    case "fastest":
    case "ready_soonest":
      return "Next soonest";
    case "top_rated":
      return "Next top rated";
    case "lowest_price":
    case "cheapest":
      return "Next cheapest";
    case "fewest_jobs":
      return "Next shortest line";
    default:
      return "Next nearest";
  }
}

/** "Shop 2 of 3". */
export function shopOfRound(express: Pick<ExpressOrder, "request">): string {
  const request = express.request;
  return `Shop ${request?.shopInRound ?? 1} of ${request?.shopsPerRound ?? 3}`;
}

/** Same price, cheaper or (never automatic) dearer than the attempt before. */
export function priceAgainst(totalMinor: number, previousMinor: number | null | undefined): string | null {
  if (previousMinor == null) return null;
  if (totalMinor === previousMinor) return "same price";
  return totalMinor < previousMinor ? `${formatPhp(previousMinor - totalMinor)} cheaper` : null;
}

/** What happened at the shop before: a decline, or a minute with no answer. */
export function refusalLine(shop: string, outcome: "declined" | "timed_out" | null): string {
  return outcome === "timed_out"
    ? `${shop} did not answer in time. No charge was made.`
    : `${shop} is busy right now. No charge was made.`;
}

/**
 * Who said no before the pricier shop is offered, in the words of what each
 * shop actually did: a shop that let its minute run out "did not answer", it
 * did not decline (UX review C-07). Shops with the same outcome share a line.
 */
export function refusedShopsLine(shops: { name: string; outcome: "declined" | "timed_out" | null }[]): string {
  const named = shops.filter((shop) => shop.name);
  const join = (names: string[]) => names.join(" and ");
  const declined = named.filter((shop) => shop.outcome !== "timed_out").map((shop) => shop.name);
  const silent = named.filter((shop) => shop.outcome === "timed_out").map((shop) => shop.name);
  const parts = [declined.length ? `${join(declined)} declined.` : null, silent.length ? `No answer from ${join(silent)}.` : null];
  return parts.filter(Boolean).join(" ");
}

/** The refusal recorded on an earlier attempt's events. */
export function refusalOf(express: Pick<ExpressOrder, "events"> | null | undefined): "declined" | "timed_out" | null {
  const events = express?.events ?? [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const state = events[index].state;
    if (state === "declined") return "declined";
    if (state === "timed_out") return "timed_out";
  }
  return null;
}

/**
 * Under "No Nearby shop took it": how many shops this round really asked
 * (`request.shopInRound`, never `shopsPerRound`, which is only the limit), and
 * for a single shop what it did. A shop whose minute ran out did not answer;
 * it did not say no (production run 1210N).
 */
export function exhaustedLine(express: Pick<ExpressOrder, "request" | "events"> | null | undefined): string {
  const asked = express?.request?.shopInRound ?? null;
  if (asked != null && asked > 1) return `We asked ${asked} shops. Nothing was charged.`;
  const outcome = refusalOf(express);
  if (outcome === "timed_out") return "The shop did not answer in time. Nothing was charged.";
  if (outcome === "declined") return "The shop said no. Nothing was charged.";
  return "Nothing was charged.";
}

/** "₱3" a page, when every page cost the same; null when it cannot be said exactly. */
export function perPageMinor(printingMinor: number, pages: number): number | null {
  if (!pages || pages <= 0 || printingMinor % pages !== 0) return null;
  return printingMinor / pages;
}

function pesos(minor: number): string {
  return formatPhp(minor).replace(/\.00$/, "");
}

/**
 * The tallest the breakdown's rows may stand before they scroll inside their
 * box: a fifth of the window, never under four rows. On a 390x844 phone the
 * QR, the receipt and Send receipt then stay on screen with 20 extras.
 */
export function moneyBoxRowsMaxHeight(windowHeight: number): number {
  return Math.max(112, Math.round(windowHeight * 0.2));
}

/** The smallest the step labels shrink to before one is cut: 12pt becomes about 8.5pt. */
export const STEP_LABEL_MIN_SCALE = 0.7;

/**
 * How far the four step labels shrink, together, so each fits its quarter of
 * the line (`room`) when they need `natural` at full size: 1 at the usual text
 * size. At text 2.0 "Preview" needed more than a quarter of a 360pt phone and
 * read "Previe…" (dev-androidfixes-extras-20261218, item 3). Leaves 2pt of
 * slack, as a scaled face is not exactly proportional.
 */
export function stepLabelScale(room: number, natural: readonly number[]): number {
  const widest = Math.max(0, ...natural);
  const fits = room - 2;
  if (room <= 0 || widest <= fits) return 1;
  return Math.max(STEP_LABEL_MIN_SCALE, fits / widest);
}

export type MoneyRow = {
  label: string;
  value: string;
  strong?: boolean;
  note?: string | null;
  /** A small chip after the label: "added by shop" on an extra agreed in chat. */
  tag?: string | null;
  /** Tap-to-explain copy for GRIDGO's service fee row; null/omitted for plain rows. */
  explainer?: string | null;
};

/** The chip on an extra the shop added after agreeing it in chat (2F969819). */
export const ADDED_BY_SHOP = "added by shop";

/** "Staple by set · 3 ×" rows for extras the shop's acceptance committed. */
export function extrasRows(extras: ExpressShopExtras | null | undefined): MoneyRow[] {
  if (!extras?.applied) return [];
  return extras.items.map((item) => ({
    label: item.quantity > 1 ? `${item.label} · ${item.quantity} ×` : item.label,
    value: pesos(item.amountMinor),
    tag: item.marker || ADDED_BY_SHOP,
  }));
}

/**
 * The accepted screen's breakdown: Printing (pages × the shop's price),
 * GRIDGO's fee, delivery when there is a rider, then the total.
 */
export function moneyRows(
  money: ExpressMoney,
  options: { showFee: boolean; delivery: boolean; home: boolean; extras?: ExpressShopExtras | null },
): MoneyRow[] {
  const pages = money.printedPages;
  const unit = perPageMinor(money.printingMinor, pages);
  const pagesWord = `${pages} ${pages === 1 ? "page" : "pages"}`;
  const rows: MoneyRow[] = [];
  const extras = extrasRows(options.extras);
  if (options.showFee) {
    const printing = unit != null
      ? `Printing · ${pagesWord} × ${pesos(unit)}${options.home ? "" : " · shop price"}`
      : `Printing · ${pagesWord}`;
    rows.push({ label: printing, value: pesos(money.printingMinor) });
    rows.push(...extras);
    // The fee's name and GRIDGO's amount only: the server rounds printing plus
    // fee up to the next ₱0.50, so a rule beside it ("min ₱5" next to ₱5.49)
    // named a figure it did not produce (review B4).
    rows.push({ label: EXPRESS_SERVICE_FEE_LABEL, value: pesos(money.gridgoFeeMinor), explainer: SERVICE_FEE_EXPLAINER });
  } else {
    // No fee to name (zero, or an older GRIDGO without it): Printing carries it all.
    rows.push({ label: `Printing · ${pagesWord}`, value: pesos(money.printingMinor + money.gridgoFeeMinor) });
    rows.push(...extras);
  }
  // An API that sends the sum without the items still shows it.
  if (money.extrasMinor && !extras.length) rows.push({ label: "Extras", value: pesos(money.extrasMinor), tag: ADDED_BY_SHOP });
  if (options.delivery && money.deliveryFeeMinor != null) {
    rows.push({ label: "Delivery · rider", value: pesos(money.deliveryFeeMinor) });
  }
  if (money.discountMinor > 0) rows.push({ label: "Discount", value: `−${pesos(money.discountMinor)}` });
  rows.push({ label: "Total", value: pesos(money.totalMinor), strong: true });
  return rows;
}

/**
 * The price check's title and line, by how the new total compares with the
 * old one. Only a pricier shop "costs more"; one at the same price or less
 * still waits for the client's yes, so it says so without the price claim,
 * and the "we send it on our own" note is left off (review of C-07).
 */
export function priceCheckWords(candidate: Pick<ExpressRerouteCandidate, "totalMinor" | "previousTotalMinor">, refused: string): {
  title: string;
  line: string;
  automaticNote: boolean;
} {
  const pricier = candidate.totalMinor > candidate.previousTotalMinor;
  if (pricier) return { title: "The next shop costs more", line: `${refused} We only move you to a pricier shop if you say yes.`, automaticNote: true };
  const title = candidate.totalMinor === candidate.previousTotalMinor ? "The next shop costs the same" : "The next shop costs less";
  return { title, line: `${refused} We move you to the next shop when you say yes.`, automaticNote: false };
}

/**
 * Where the map stands on a price check reopened without the request's map
 * in memory: the offered shop's pin from the shops the client saw, or no pin
 * at all. Never the shop that did not take it (review of C-07). Null when
 * the order is not on a price check.
 */
export function offeredShopPin(
  order: Pick<Order, "expressOrder">,
  known: Record<string, { location?: { lat: number; lng: number } | null; printerType?: string | null }>,
): { lat: number; lng: number } | "none" | null {
  const reroute = order.expressOrder?.reroute;
  if (reroute?.status !== "price_check" || !reroute.candidate) return null;
  const candidate = reroute.candidate;
  if (candidate.printerType === "home") return "none";
  const shop = known[candidate.supplierId];
  if (!shop || shop.printerType === "home" || !shop.location) return "none";
  return { lat: shop.location.lat, lng: shop.location.lng };
}

/** The live total the order charges now, after any price lowering, raise or extra. */
export function liveOrderTotalMinor(
  order: Pick<Order, "totalMinor" | "effectiveTotalMinor" | "supplementalTotalMinor" | "expressOrder">,
): number | null {
  const expressTotal = order.expressOrder?.money?.totalMinor ?? order.expressOrder?.payment?.options?.amountMinor ?? null;
  if (typeof expressTotal === "number" && Number.isFinite(expressTotal)) return expressTotal;
  const base = order.effectiveTotalMinor ?? order.totalMinor ?? null;
  if (typeof base === "number" && Number.isFinite(base)) return base + (order.supplementalTotalMinor ?? 0);
  return null;
}

/**
 * The map cards behind the Accept-first and Pickup PIN screens: the lit shop's
 * pin always carries the live order total (or the offered candidate's total on
 * a price check), never the stale figure captured before Send.
 */
export function backdropPinCards(
  cards: ExpressShop[],
  order: Pick<Order, "supplierId" | "totalMinor" | "effectiveTotalMinor" | "supplementalTotalMinor" | "expressOrder">,
): ExpressShop[] {
  const candidate = order.expressOrder?.reroute?.status === "price_check"
    ? (order.expressOrder.reroute.candidate ?? null)
    : null;
  const current = candidate?.supplierId ?? order.supplierId ?? order.expressOrder?.currentSupplierId ?? null;
  if (!current) return cards;
  const liveTotal = candidate ? candidate.totalMinor : liveOrderTotalMinor(order);
  return cards.map((card) => {
    if (card.supplierId !== current) return card;
    if (!candidate && card.askPrice === true) return askedPinCard(card, order);
    if (typeof liveTotal !== "number" || !Number.isFinite(liveTotal)) return card;
    const pages = order.expressOrder?.money?.printedPages ?? card.price?.printedPages ?? 0;
    return {
      ...card,
      ...(candidate ? { askPrice: false, pricePending: false, expressAvailable: true, selectable: true } : {}),
      price: card.price
        ? { ...card.price, totalMinor: liveTotal }
        : { totalMinor: liveTotal, printedPages: pages, perPageMinor: 0, perPageMixed: false },
      quote: card.quote ? { ...card.quote, totalMinor: liveTotal } : card.quote,
    };
  });
}

/**
 * The pricier shop's breakdown on "The next shop costs more". The candidate
 * carries its discounted total but not the discount, so a positive gap is
 * that discount; any other gap leaves the new total alone (7AF18935).
 */
export function candidateRows(
  candidate: ExpressRerouteCandidate,
  options: { pages: number; showFee: boolean },
): MoneyRow[] {
  const unit = perPageMinor(candidate.printingMinor, options.pages);
  const pagesWord = `${options.pages} ${options.pages === 1 ? "page" : "pages"}`;
  const rows: MoneyRow[] = [];
  const split = expressSplit({
    printingMinor: candidate.printingMinor,
    feeMinor: candidate.gridgoFeeMinor,
    deliveryMinor: candidate.deliveryFeeMinor,
    totalMinor: candidate.totalMinor,
    unnamedDiscount: "Discount",
  });
  if (split) {
    if (options.showFee) {
      rows.push({ label: unit != null ? `${pagesWord} × ${pesos(unit)}` : pagesWord, value: pesos(split.printingMinor) });
      // The candidate's own fee, never labelled with the previous shop's rule.
      rows.push({ label: EXPRESS_SERVICE_FEE_LABEL, value: pesos(split.feeMinor), explainer: SERVICE_FEE_EXPLAINER });
    } else {
      rows.push({ label: pagesWord, value: pesos(split.printingMinor + split.feeMinor) });
    }
    if (split.deliveryMinor > 0) rows.push({ label: "Delivery · rider", value: pesos(split.deliveryMinor) });
    for (const discount of split.discounts) rows.push({ label: discount.label, value: `−${pesos(discount.minor)}` });
  }
  rows.push({
    label: "New total",
    value: pesos(candidate.totalMinor),
    strong: true,
    note: `was ${formatPhp(candidate.previousTotalMinor)}`,
  });
  return rows;
}

export { pesos as shortPesos };

/** "450 m" or "1.2 km". */
export function metresLine(meters: number | null | undefined): string | null {
  if (meters == null || !Number.isFinite(meters)) return null;
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(1).replace(/\.0$/, "")} km`;
}

/** "~10 min" until a time; null once it passed or there is none. */
export function readyInLine(readyAt: string | null | undefined, now: number): string | null {
  if (!readyAt) return null;
  const minutes = Math.ceil((Date.parse(readyAt) - now) / 60_000);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  // Minutes only while they read as soon; a later promise is a day and a time.
  if (minutes <= 90) return `Ready in ~${minutes} min`;
  return readyLine(readyAt, new Date(now));
}

export type PayChoice = {
  method: "cash_at_pickup" | "qr_ph";
  available: boolean;
  /** Why it is not offered, said on the crossed-out choice. */
  reason: string | null;
};

const CASH_REASONS: Record<string, string> = {
  home_printer_qr_only: "Not for home printers",
  cash_disabled: "Not available right now",
  shop_cash_disabled: "This shop takes QR only",
  cash_pickup_only: "Pick up only",
  cash_individual_only: "Personal accounts only",
  cash_limit_exceeded: "Over the cash limit",
};

/** Cash at pickup first, QR Ph second — whatever the API offers, as it offers it. */
export function payChoices(methods: ExpressPayOption[] | null | undefined): { cash: PayChoice; qr: PayChoice } {
  const cash = methods?.find((row) => row.method === "cash_at_pickup");
  const qr = methods?.find((row) => row.method === "qr_ph");
  return {
    cash: {
      method: "cash_at_pickup",
      available: cash?.available === true,
      reason: cash?.available ? null : (CASH_REASONS[cash?.reason ?? ""] ?? "Not available"),
    },
    qr: { method: "qr_ph", available: qr?.available === true, reason: qr?.available ? null : (qr?.reason ?? null) },
  };
}

/** The choice selected when the accepted screen opens: the API's default, else what is left. */
export function defaultPayMethod(
  options: { defaultMethod: "cash_at_pickup" | "qr_ph" | null; methods: ExpressPayOption[] } | null | undefined,
): "cash_at_pickup" | "qr_ph" | null {
  if (!options) return null;
  const { cash, qr } = payChoices(options.methods);
  if (options.defaultMethod === "cash_at_pickup" && cash.available) return "cash_at_pickup";
  if (options.defaultMethod === "qr_ph" && qr.available) return "qr_ph";
  return cash.available ? "cash_at_pickup" : qr.available ? "qr_ph" : null;
}

export function unavailableQrLine(qr: ExpressPayOption | undefined): string {
  switch (qr?.reason) {
    case "manual_review_closed":
      return qr.reviewHours
        ? `Receipt review is closed. Review hours are ${reviewHoursLine(qr.reviewHours)} (Davao time).`
        : "Receipt review is closed for this amount.";
    case "home_printer_order_limit":
      return "This amount is above the home printer’s QR payment limit.";
    case "payment_not_required":
      return "This order has no payment due.";
    default:
      return "QR Ph is unavailable for this order right now.";
  }
}

/** The line under Send receipt: when the shop starts, for this amount. */
export function qrReleaseLine(qr: ExpressPayOption | undefined, amountMinor: number): string {
  const limit = qr?.instantMaxMinor;
  // GRIDGO says whether this receipt starts the shop; a threshold only reads it for an older API.
  if (qr?.shopStartsOnReceipt === false) {
    const over = limit != null && amountMinor > limit ? `Over ${pesos(limit)}, ` : "";
    return `${over}GRIDGO checks it within ${qr.reviewMinutes ?? 3} min before printing.`;
  }
  if (qr?.confirmation === "gateway") return "The shop starts printing as soon as you pay.";
  if (qr?.shopStartsOnReceipt === true && !(limit != null && amountMinor <= limit)) return "The shop starts printing as soon as you send it.";
  if (limit != null && amountMinor <= limit) {
    return `Under ${pesos(limit)}, the shop starts printing as soon as you send it.`;
  }
  const minutes = qr?.reviewMinutes ?? 3;
  return `Over ${limit != null ? pesos(limit) : "the limit"}, GRIDGO checks it within ${minutes} min before printing.`;
}

/** "8 AM – 5 PM" from the review hours. */
export function reviewHoursLine(hours: { opens: string; closes: string } | null | undefined): string {
  if (!hours) return "8 AM – 5 PM";
  return `${clock12(hours.opens)} – ${clock12(hours.closes)}`;
}

function clock12(value: string): string {
  const [h, m] = value.split(":").map((part) => Number(part));
  if (!Number.isFinite(h)) return value;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

/** Where a home printer meets the client: "Guardhouse · Green gate by the chapel". */
export function pickupPointTitle(point: { kind: string; description: string }): string {
  const kind = point.kind === "gate" ? "Gate" : point.kind === "guardhouse" ? "Guardhouse" : point.kind === "landmark" ? "Landmark" : null;
  return kind ? `${kind} · ${point.description}` : point.description;
}

/** "450 m · 6 min walk" for short walks under 1 km; "5.2 km" farther away. */
export function walkLine(point: { distanceMeters: number; walkingTimeMinutes: number }): string {
  return [
    metresLine(point.distanceMeters),
    pickupWalkWords({ fulfilment: "pickup", distanceMeters: point.distanceMeters, walkingTimeMinutes: point.walkingTimeMinutes }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The reroute errors a client can meet, in plain words. */
export function rerouteErrorLine(code: string | null, refusal: "declined" | "timed_out" | null = null): string {
  switch (code) {
    case "express_price_changed":
      return "That price just changed. Check the new total and try again.";
    case "express_shop_already_asked":
      // Say what the shop really did: only a decline is a "no".
      if (refusal === "timed_out") return "That shop did not answer in time. Pick another one.";
      if (refusal === "declined") return "That shop already said no. Pick another one.";
      return "That shop already had this request. Pick another one.";
    case "express_shop_unavailable":
      return "That shop can't take it right now. Pick another one.";
    case "express_reroute_not_waiting":
      return "Your request already moved on. Here is where it is now.";
    case "express_cancel_unavailable":
      return "It can't be cancelled now. Here is where it stands.";
    case "express_payment_expired":
      return "The time to pay ran out. If you already paid, message GRIDGO with your receipt.";
    case "express_payment_not_due":
      return "This order moved on before your payment arrived. Here is where it stands now.";
    case "express_cash_unavailable":
      return "Cash isn't available for this order. Pay with QR Ph.";
    case "express_qr_unavailable":
      return "QR Ph isn't available for this order right now.";
    case "payment_reference_required":
      return "Add the reference number from your receipt.";
    case "payment_proof_already_used":
      return "That receipt was already used on another order.";
    case "payment_reference_already_used":
      return "That reference was already used on another order.";
    default:
      return "That did not go through. Try again.";
  }
}
