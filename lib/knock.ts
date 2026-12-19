import { ApiError, type ExpressCardKnock, type ExpressKnock, type ExpressShop, type Notification, type Order, type StoredFile } from "@/lib/api";
import { FILE_FORMAT_NOT_ACCEPTED, fileFormatRefusalLine, refusedFile } from "@/lib/expressFileRefusal";
import { isHomePrinter } from "@/lib/homePrinter";
import { expressView } from "@/lib/expressOrder";
import { planSizeLabel } from "@/lib/expressPreview";
import { closedHoursLine } from "@/lib/printerMap";
import type { ExpressPlanSize, ExpressProduct } from "@/lib/express";

/**
 * Knock a closed shop (gridgo-api#583, piece C1): a client asks one shop that
 * is closed by its weekly hours to take this Express job. The rules here are
 * the card's; the server decides who can be knocked, and says so on the card
 * (piece S7). Nothing here reads the network or a clock of its own: every
 * counter is drawn from `expiresAt` / `nextKnockAt` against the time passed in.
 */

/**
 * The knock facts on a closed card, or null when the server sent none (an
 * older server, Knock switched off, or a card greyed for any other reason).
 */
export function knockOffer(card: Pick<ExpressShop, "knock" | "unavailableReason" | "expressAvailable">): ExpressCardKnock | null {
  const knock = card.knock;
  if (!knock || typeof knock !== "object") return null;
  // Only a shop closed for its hours can be knocked (CEO answer Q3); a card
  // that can take the job, or is greyed for any other reason, never shows it.
  if (card.expressAvailable !== false) return null;
  if (card.unavailableReason !== "closed_now" && card.unavailableReason !== "closed_hours") return null;
  return knock;
}

/** Where a card's Knock stands, for the one block it draws. */
export type KnockView =
  | { kind: "ready" }
  | { kind: "waiting"; knock: Pick<ExpressKnock, "id" | "job" | "createdAt" | "expiresAt"> }
  /**
   * `fromCard`: only the map's card says so (a cold start, another phone, an
   * answer this phone did not see arrive), so the card offers the request
   * instead of opening it by itself.
   */
  | { kind: "accepted"; orderId: string; fromCard: boolean }
  /**
   * The answer stays on the card. `knockAgain`: GRIDGO would take another
   * knock now (no wait left, knocks left today), so Knock is offered under it.
   */
  | { kind: "declined"; knockAgain: boolean }
  | { kind: "expired"; knockAgain: boolean }
  /** Knocked lately: again only after `nextKnockAt`. */
  | { kind: "soon" }
  /** Today's knocks are used up. */
  | { kind: "limit" };

/** The client's own knock record and limits, as `POST`/`GET /express/knocks` answered. */
export type KnockRecord = {
  knock: ExpressKnock | null;
  nextKnockAt: string | null;
  knocksLeftToday: number | null;
};

const at = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * How long an answer stays on the card after the wait it ended. The card's
 * own knock is the latest of the day (S7), so a "didn't answer in time" from
 * the morning would otherwise stand on the card all day. It never holds Knock
 * back: once GRIDGO would take another knock, the answer offers it (QA N1).
 */
const ANSWER_SHOWN_MS = 15 * 60_000;

/**
 * The card's state. A knock read on this phone wins over the card's own
 * snapshot, which was read with the map. A waiting knock past `expiresAt`
 * reads as expired at once: the server says the same from that moment.
 *
 * `opened`: orders this phone already opened from a yes. A yes only the card
 * carries for one of them belongs to a job already taken, so a new draft for
 * that shop is not offered "Open your request" (QA N2).
 *
 * `ended`: orders a yes opened that the phone already knows are over
 * (`knockOrderEnded`). Such a yes is no request to open, so the card falls
 * back to what GRIDGO says about a new knock (switch-on test, finding F2).
 */
export function knockView(
  offer: ExpressCardKnock | null,
  record: KnockRecord | null,
  nowMs: number,
  opened: Readonly<Record<string, true>> = {},
  ended: Readonly<Record<string, true>> = {},
): KnockView | null {
  if (!offer && !record?.knock) return null;
  const knock = record?.knock ?? null;
  const status = knock ? knock.status : (offer?.status ?? null);
  const expiresAt = knock ? knock.expiresAt : (offer?.expiresAt ?? null);
  const end = at(expiresAt);
  if (status === "waiting") {
    if (end != null && nowMs >= end) return answered("expired", end, record, offer, nowMs);
    if (knock) return { kind: "waiting", knock };
    if (offer?.id && expiresAt) return { kind: "waiting", knock: { id: offer.id, job: null, createdAt: offer.createdAt ?? null, expiresAt } };
  }
  if (status === "accepted") {
    const orderId = knock ? (knock.orderId ?? null) : (offer?.orderId ?? null);
    if (orderId && !knock && opened[orderId]) return limitView(record, offer, nowMs);
    if (orderId && ended[orderId]) return limitView(record, offer, nowMs);
    if (orderId) {
      if (end != null && nowMs - end > ANSWER_SHOWN_MS) return limitView(record, offer, nowMs);
      return { kind: "accepted", orderId, fromCard: !knock };
    }
  }
  if (status === "declined") return answered("declined", end, record, offer, nowMs);
  if (status === "expired") return answered("expired", end, record, offer, nowMs);
  return limitView(record, offer, nowMs);
}

/**
 * Whether the order a knock's yes opened is over, from what the phone already
 * holds: the order as the orders list read it, and whether an inbox row for
 * it carries a live `orderState` of cancelled. Over is cancelled, or the time to pay
 * ran out with nothing sent (GRIDGO cancels it moments later). Nothing here
 * reads the network; an order the phone has not seen is not over.
 */
export function knockOrderEnded(
  order: (Pick<Order, "fulfillmentMode" | "expressOrder"> & Partial<Pick<Order, "state" | "payments">>) | null | undefined,
  inboxCancelled: boolean,
  nowMs: number,
): boolean {
  if (inboxCancelled) return true;
  if (!order) return false;
  if (order.state === "cancelled") return true;
  if (!order.expressOrder || typeof order.expressOrder !== "object") return false;
  return expressView(order, null, nowMs).phase === "pay_expired";
}

/**
 * `knockOrderEnded` over what the phone holds for one order: the orders list
 * snapshot (`lib/recentOrders.ts`) and the inbox rows. A snapshot from another
 * account counts for nothing. A stale one (an orders invalidation kept its
 * rows) counts only for a cancelled order, which never comes back: its
 * "unpaid" may already be paid, so the pay-window check never runs on it.
 */
export function knockOrderEndedFrom(
  orderId: string | null,
  snapshot: { owner: number; orders: Order[] | null; stale: boolean },
  generation: number,
  inbox: readonly Pick<Notification, "orderId" | "orderState">[],
  nowMs: number,
): boolean {
  if (!orderId) return false;
  const inboxCancelled = inbox.some((item) => item.orderId === orderId && item.orderState === "cancelled");
  const row = snapshot.owner === generation ? (snapshot.orders?.find((order) => order.id === orderId) ?? null) : null;
  if (row && snapshot.stale) return inboxCancelled || row.state === "cancelled";
  return knockOrderEnded(row, inboxCancelled, nowMs);
}

function answered(
  kind: "declined" | "expired",
  end: number | null,
  record: KnockRecord | null,
  offer: ExpressCardKnock | null,
  nowMs: number,
): KnockView | null {
  const next = limitView(record, offer, nowMs);
  if (end != null && nowMs - end > ANSWER_SHOWN_MS) return next;
  return { kind, knockAgain: next?.kind === "ready" };
}

/** No knock in play: Knock, when the client may knock again, the day's limit, or nothing. */
function limitView(record: KnockRecord | null, offer: ExpressCardKnock | null, nowMs: number): KnockView | null {
  // Night knocks off (gridgo-api#641) hides Knock even while a limit is the reason reported.
  if (offer?.nightKnocksOff === true) return null;
  // The shop's app is too old to answer a knock (gridgo-api#646): no Knock, whatever the limits say.
  if (offer?.reason === "shop_app_outdated") return null;
  const left = record ? record.knocksLeftToday : (offer?.knocksLeftToday ?? null);
  const nextKnockAt = record ? record.nextKnockAt : (offer?.nextKnockAt ?? null);
  if (left === 0) return { kind: "limit" };
  const next = at(nextKnockAt);
  if (next != null && next > nowMs) return { kind: "soon" };
  // The map's own word on a new knock: a reason other than the limits hides
  // Knock (Night knocks off, a hold, the shop opened). A record this phone
  // read is newer than the map's only on the limits it carries.
  if (offer && offer.canKnock === false && offer.reason !== "knock_too_soon" && offer.reason !== "knock_daily_limit") return null;
  // A too-soon card whose wait has passed may knock again before the map is read again.
  if (offer && offer.canKnock !== true && offer.reason !== "knock_too_soon" && !record) return null;
  return { kind: "ready" };
}

/* ------------------------------------------------------------------ */
/* Copy (CEO screens 1 and 2, answers Q4, Q8 and Q11)                   */
/* ------------------------------------------------------------------ */

/**
 * How the card names the printer. A shop is its full name: a first word is
 * not reliably a person's name ("The", "St."). A home printer has no name a
 * client may see, so it is "the printer".
 */
export function knockName(card: Pick<ExpressShop, "name" | "printerType">): { inline: string; start: string } {
  if (isHomePrinter(card)) return { inline: "the printer", start: "The printer" };
  const name = card.name.trim() || "this shop";
  return { inline: name, start: name === "this shop" ? "This shop" : name };
}

/** "Opens Mon 8:00 AM" for the card's header, or null when GRIDGO sent no opening time (CEO answer Q9). */
export function knockOpensWords(card: Pick<ExpressShop, "nextOpeningAt" | "hours">, now: Date = new Date()): string | null {
  const line = closedHoursLine(card, now);
  const opens = line.split(" · ")[1] ?? null;
  return opens && opens.startsWith("Opens") ? opens : null;
}

export function knockButtonLine(card: Pick<ExpressShop, "name" | "printerType">): string {
  return `Knock: ask ${knockName(card).inline} to take it`;
}

export function knockButtonSubline(card: Pick<ExpressShop, "name" | "printerType">): string {
  return `${knockName(card).start} gets one alert about your job`;
}

export function knockedTitle(card: Pick<ExpressShop, "name" | "printerType">): string {
  return `Knocked ${knockName(card).inline}`;
}

const DOCUMENT_PAPERS: Record<string, string> = { a4: "A4", a3: "A3", short: "Short", long: "Long" };
const PLAN_TYPES: Record<string, string> = { whiteprint: "Whiteprint", blue_ink: "Blue ink", blue_paper: "Blue paper" };
const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 sheets A1 Whiteprint", the same words the shop's alert uses. */
export function knockJobSummary(job: ExpressKnock["job"]): string {
  const plans = job?.productType === "plans";
  const items = Array.isArray(job?.items) ? job.items : [];
  if (!items.length) return plans ? "Plans" : "Documents";
  const named = items.slice(0, 3).map((item) => {
    const quantity = Number.isFinite(item.quantity) ? Number(item.quantity) : 1;
    if (plans) {
      const size = planSizeLabel(String(item.paper ?? "") as ExpressPlanSize);
      return `${counted(quantity, "sheet", "sheets")} ${/^a\d$/i.test(size) ? size.toUpperCase() : size} ${PLAN_TYPES[item.planType ?? ""] ?? "Whiteprint"}`;
    }
    const paper = DOCUMENT_PAPERS[item.paper ?? ""] ?? String(item.paper ?? "").toUpperCase();
    return `${counted(quantity, "page", "pages")} ${paper} ${item.colour === "bw" ? "B&W" : "colour"}`;
  });
  const more = items.length - named.length;
  return more > 0 ? `${named.join(", ")} and ${more} more` : named.join(", ");
}

/** "2 sheets A1 Whiteprint · pick up. We'll tell you as soon as they answer." */
export function knockJobLine(knock: { job: ExpressKnock["job"] }): string {
  const answer = "We'll tell you as soon as they answer.";
  if (!knock.job) return answer;
  const how = knock.job.fulfillmentMode === "delivery" ? "delivery" : "pick up";
  return `${knockJobSummary(knock.job)} · ${how}. ${answer}`;
}

/**
 * Whole minutes of the wait, never 0 once the knock is out: "Waiting 2 of 15 min".
 * A knock known only from the map has no start, so it says what is left.
 */
export function knockWaitingLine(knock: Pick<ExpressKnock, "createdAt" | "expiresAt">, nowMs: number): string | null {
  const end = at(knock.expiresAt);
  if (end == null) return null;
  const start = at(knock.createdAt);
  if (start == null || end <= start) {
    const left = Math.max(1, Math.ceil((end - nowMs) / 60_000));
    return `Waiting · ${left} min left`;
  }
  const total = Math.round((end - start) / 60_000);
  const gone = Math.min(total, Math.max(1, Math.ceil((nowMs - start) / 60_000)));
  return `Waiting ${gone} of ${total} min`;
}

/** How far through the wait, 0 to 1, for the three dots beside "Knocked". */
export function knockWaitShare(knock: Pick<ExpressKnock, "createdAt" | "expiresAt">, nowMs: number): number {
  const end = at(knock.expiresAt);
  const start = at(knock.createdAt);
  if (end == null || start == null || end <= start) return 0;
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
}

function knocksLeftWords(left: number): string {
  return left === 1 ? "1 knock left today." : `${left} knocks left today.`;
}

/**
 * "You can knock Dara Blueprint again in 13 min. 2 knocks left today."
 * The minutes count down on the phone from `nextKnockAt`. Null when there is
 * nothing to say (no wait and no count).
 */
export function knockAgainLine(
  card: Pick<ExpressShop, "name" | "printerType">,
  record: Pick<KnockRecord, "nextKnockAt" | "knocksLeftToday">,
  nowMs: number,
): string | null {
  const left = record.knocksLeftToday;
  if (left === 0) return KNOCK_LIMIT_LINE;
  const next = at(record.nextKnockAt);
  const minutes = next != null && next > nowMs ? Math.ceil((next - nowMs) / 60_000) : 0;
  const count = typeof left === "number" ? knocksLeftWords(left) : null;
  if (minutes > 0) return [`You can knock ${knockName(card).inline} again in ${minutes} min.`, count].filter(Boolean).join(" ");
  return count;
}

/** What the card says once today's knocks are used up. */
export const KNOCK_LIMIT_LINE = "No knocks left today.";

/** CEO answer Q8: the shop said Not today. */
export function knockDeclinedTitle(card: Pick<ExpressShop, "name" | "printerType">): string {
  return `${knockName(card).start} can't take it today`;
}

/** CEO answer Q11: no answer within the wait. */
export function knockExpiredTitle(card: Pick<ExpressShop, "name" | "printerType">): string {
  return `${knockName(card).start} didn't answer in time`;
}

export const KNOCK_EXPIRED_BODY = "Try another shop or order the regular way. Nothing was charged.";

/** The notice type gridgo-api writes when a knock is answered (`knockAnswerNotice`). */
export const KNOCK_ANSWER_NOTIFICATION_TYPE = "express_knock_answer";

/* ------------------------------------------------------------------ */
/* Refusals                                                            */
/* ------------------------------------------------------------------ */

export const KNOCK_OFFLINE = "Knock not sent. Check your connection and try again.";
export const KNOCK_FAILED = "Knock not sent. Try again.";
export const KNOCK_NOT_POSSIBLE = "This shop can't be knocked right now. Try another shop or order the regular way.";
export const KNOCK_SHOP_OPEN = "This shop is open now. The map is updating.";

/** What a failed knock means for the card: say a line, hide Knock, or keep the limits it sent. */
export type KnockFailure = {
  line: string | null;
  /** The server will not take a knock on this card: Knock goes until the map is read again. */
  hide: boolean;
  /** The map is out of date (the shop opened, or its pin changed): read it again. */
  reloadMap: boolean;
  /** `knock_too_soon` / `knock_daily_limit` carry the limits; they replace the card's. */
  limits: Pick<KnockRecord, "nextKnockAt" | "knocksLeftToday"> | null;
  /** Worth the same tap again (offline, a server error). */
  retry: boolean;
};

function bodyOf(error: unknown): Record<string, unknown> | null {
  return error instanceof ApiError && typeof error.body === "object" && error.body ? (error.body as Record<string, unknown>) : null;
}

/** The order a knock was for: a refusal about a file names that file's type. */
export type KnockOrder = {
  product?: ExpressProduct | null;
  files?: readonly Pick<StoredFile, "fileId" | "detectedContentType">[];
};

export function knockFailure(error: unknown, order: KnockOrder = {}): KnockFailure {
  if (!(error instanceof ApiError)) return { line: KNOCK_OFFLINE, hide: false, reloadMap: false, limits: null, retry: true };
  const body = bodyOf(error);
  const code = typeof body?.error === "string" ? body.error : null;
  const limits = {
    nextKnockAt: typeof body?.nextKnockAt === "string" ? body.nextKnockAt : null,
    knocksLeftToday: typeof body?.knocksLeftToday === "number" ? body.knocksLeftToday : null,
  };
  switch (code) {
    case "knock_too_soon":
    case "knock_daily_limit":
      // Read the map again: a knock this phone lost the answer to shows there as waiting.
      return { line: null, hide: false, reloadMap: true, limits, retry: false };
    case "shop_app_outdated":
      // The shop's app cannot answer a knock (gridgo-api#646): Knock goes quietly,
      // and the map is read again so the card says what it says for such a shop.
      return { line: null, hide: true, reloadMap: true, limits: null, retry: false };
    case "shop_open":
      return { line: KNOCK_SHOP_OPEN, hide: true, reloadMap: true, limits: null, retry: false };
    case "express_delivery_minimum_not_met":
      return {
        line: typeof body?.message === "string" ? body.message : "Delivery needs the minimum printing subtotal. Switch to pickup for no minimum.",
        hide: true,
        reloadMap: false,
        limits: null,
        retry: false,
      };
    case FILE_FORMAT_NOT_ACCEPTED:
      // This shop's listing does not take one of the files, so the same knock would be refused
      // again: Knock goes, and the line says which type and what to add instead.
      return {
        line: fileFormatRefusalLine({ product: order.product, file: refusedFile(order.files ?? [], body?.fileId) }),
        hide: true,
        reloadMap: false,
        limits: null,
        retry: false,
      };
    case "shop_not_found":
    case "shop_not_knockable":
    case "night_knocks_off":
    case "express_off":
    case "service_coming_soon":
    case "not_found":
      // `not_found`: Knock is switched off on GRIDGO since the map was read.
      return { line: KNOCK_NOT_POSSIBLE, hide: true, reloadMap: code !== "not_found", limits: null, retry: false };
    default:
      if (error.status >= 500 || error.status === 0) return { line: KNOCK_FAILED, hide: false, reloadMap: false, limits: null, retry: true };
      return { line: KNOCK_NOT_POSSIBLE, hide: true, reloadMap: false, limits: null, retry: false };
  }
}

/** An order a knocked shop's yes made: for that shop only, never rerouted (gridgo-api S4). */
export function isKnockOrder(order: Pick<Order, "expressOrder"> | null | undefined): boolean {
  return order?.expressOrder?.fromKnock === true;
}

/**
 * The accept-first wait on a knocked order, in the words of CEO answers Q8 and
 * Q11: a miss or a no ends it, and the client tries another shop or the
 * regular way. Never "we send it to the next nearest open shop".
 */
export function knockOrderMoveLine(windowWords: string | null): string {
  return windowWords
    ? `No answer in ${windowWords}, or they say no? Try another shop or order the regular way.`
    : "If they don't answer in time, or say no, try another shop or order the regular way.";
}
