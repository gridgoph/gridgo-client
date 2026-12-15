import type { ExpressShop } from "@/lib/api";
import type { DefaultPlaceSpot } from "@/lib/expressPlace";
import { oneBody, type Dates, type Timing } from "@/lib/oneOrder";
import type { Priority, PriorityRanking } from "@/lib/priorities";
import { dateWords, positive, type Job, type Shop } from "@/lib/serviceOrder";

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
