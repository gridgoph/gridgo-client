import type { ExpressShop } from "@/lib/api";
import type { DefaultPlaceSpot } from "@/lib/expressPlace";
import { oneBody, type Dates, type Timing } from "@/lib/oneOrder";
import { lineWords } from "@/lib/printerMap";
import type { Priority, PriorityRanking } from "@/lib/priorities";
import { dateWords, orderedQuantity, positive, type Job, type Shop } from "@/lib/serviceOrder";
import { quantityUnit } from "@/lib/serviceOptions";

export type Printer = ExpressShop & {
  pickup?: Shop["pickup"];
  selectionToken?: string;
  acceptStartsAt?: string;
  rush?: boolean;
};
export type MapResult = Dates & {
  shops: Printer[];
  pick: { supplierId: string; reason: string; reasons?: string[] } | null;
  ranking: PriorityRanking;
};
export type Filters = { place: DefaultPlaceSpot | null; verifiedOnly: boolean; previousRequestId?: string };

export function mapBody(job: Job, timing: Timing, { place, verifiedOnly, previousRequestId }: Filters) {
  const origin = place ? { lat: place.lat, lng: place.lng } : undefined;
  return { ...oneBody(job), ...timing, origin, verifiedOnly, previousRequestId };
}

export function canRequest(shop: Printer, mode: Timing["mode"]) {
  return shop.selectable === true && (mode === "dated" || shop.isOpenNow === true) &&
    !!shop.selectionToken && positive(shop.price?.totalMinor ?? 0) && !!shop.readyAt && Number.isFinite(Date.parse(shop.readyAt));
}

/**
 * "No line" / "2 in line", only where GRIDGO counted it. Print now reads the
 * shop's live queue. A dated card carries `jobsAhead: 0` whatever the queue
 * is, so it says nothing rather than "No line".
 */
export function queueWords(shop: Printer, mode: Timing["mode"]) {
  return mode === "now" && canRequest(shop, mode) ? lineWords(shop.jobsAhead) : null;
}

/** "Printing · 8 pages" / "Printing · 100 pcs": what the shop's price is for, counted from the job itself. */
export function printingLabel(job: Job) {
  const units = orderedQuantity(job);
  if (!units) return "Printing";
  const paged = job.service.perPage || !!job.service.express;
  return "Printing · " + units + " " + (paged ? (units === 1 ? "page" : "pages") : quantityUnit(job.service, units));
}

export function unavailable(shop: Printer) {
  switch (shop.unavailabilityReason) {
    case "shop_closed": return "Closed";
    case "deadline_not_met": return "Can’t meet this date";
    case "express_unavailable": return "No Express";
    default: return "Can’t print these options";
  }
}

export function earliest({ earliestDay, earliestSecuredDay }: Dates) {
  if (!earliestDay) return null;
  if (earliestDay === earliestSecuredDay) return dateWords(earliestDay) + ", regular price.";
  return dateWords(earliestDay) + ", rush." + (earliestSecuredDay ? " Regular price from " + dateWords(earliestSecuredDay) + "." : "");
}

export function reorder(list: readonly Priority[], from: number, to: number) {
  const copy = [...list];
  copy.splice(Math.max(0, Math.min(to, copy.length - 1)), 0, ...copy.splice(from, 1));
  return copy;
}

export function shortDay(day: string) {
  return new Date(day).toLocaleDateString("en-GB", { timeZone: "Asia/Manila", weekday: "short", day: "numeric" });
}

export function readyTime(iso: string) {
  const time = new Date(iso);
  const zone = { timeZone: "Asia/Manila" };
  return time.toLocaleDateString("en-GB", { ...zone, weekday: "short" }) + " " +
    time.toLocaleTimeString("en-US", { ...zone, hour: "numeric", minute: time.getUTCMinutes() ? "2-digit" : undefined });
}

export function pickReason(pick: MapResult["pick"]) {
  return pick?.reasons?.filter(Boolean).join(", ") || pick?.reason;
}
