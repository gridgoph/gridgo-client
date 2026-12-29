/**
 * The shop profile on the Express map (gridgo-client#560, report 82A2F879):
 * the read GRIDGO sends (`GET /shops/:supplierId/profile`, gridgo-api
 * `docs/SHOP_PROFILE_API.md`), read forgivingly, and every word the sheet
 * and the profile say about it. Nothing here guesses a fact GRIDGO did not
 * send: no opening time it withheld, no stars under its minimum, no photo
 * that is not the shop's own.
 */
import { paperLabel, type ExpressPaper, type ExpressPlanSize } from "@/lib/express";
import { planSizeLabel } from "@/lib/expressPreview";
import { closedHoursLine, pinPesos } from "@/lib/printerMap";
import type { ProfileHours, ProfilePhoto, ProfileService, ProfileWeekday, ShopProfile } from "@/lib/shopProfileRead";

export {
  parseShopProfile,
  profileLinksStale,
  shopProfileOn,
  type ProfileHours,
  type ProfilePhoto,
  type ProfileReview,
  type ProfileService,
  type ProfileTab,
  type ProfileWeekday,
  type ShopProfile,
} from "@/lib/shopProfileRead";

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAVAO_OFFSET_MS = 8 * 60 * 60 * 1000;

/** "8:00 AM" (`full`) or "8 AM" (whole hours, the Services chip and "Open till"). */
export function clockWords(minute: number, full: boolean): string {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(m / 60);
  const minutes = m % 60;
  const hours = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const half = hours24 < 12 ? "AM" : "PM";
  if (!full && minutes === 0) return `${hours} ${half}`;
  return `${hours}:${String(minutes).padStart(2, "0")} ${half}`;
}

/** Runs of days with the same hours, in GRIDGO's Monday-first order. */
function hourRuns(weekly: ProfileWeekday[]): { from: number; to: number; opens: number; closes: number }[] {
  const runs: { from: number; to: number; opens: number; closes: number }[] = [];
  let last: ProfileWeekday | null = null;
  for (const day of weekly) {
    const open = !day.closed && day.opensMinute != null && day.closesMinute != null;
    const run = runs.at(-1);
    if (
      open &&
      run &&
      last &&
      !last.closed &&
      last.opensMinute === day.opensMinute &&
      last.closesMinute === day.closesMinute
    ) {
      run.to = day.weekday;
    } else if (open) {
      runs.push({ from: day.weekday, to: day.weekday, opens: day.opensMinute as number, closes: day.closesMinute as number });
    }
    last = day;
  }
  return runs;
}

function weekWords(weekly: ProfileWeekday[], full: boolean, dayGap: string, joiner: string): string | null {
  const runs = hourRuns(weekly);
  if (!runs.length) return null;
  return runs
    .map((run) => {
      const days = run.from === run.to ? DAY_SHORT[run.from] : `${DAY_SHORT[run.from]}–${DAY_SHORT[run.to]}`;
      return `${days}${dayGap}${clockWords(run.opens, full)}–${clockWords(run.closes, full)}`;
    })
    .join(joiner);
}

/** The Services chip: "Mon–Sat 8 AM–8 PM". Null when no day has hours. */
export function hoursChipWords(hours: ProfileHours | null): string | null {
  return hours ? weekWords(hours.weekly, false, " ", ", ") : null;
}

/** Under the closed row: "Hours: Mon–Sat, 8:00 AM–5:00 PM". */
export function weeklyHoursLine(hours: ProfileHours | null): string | null {
  const words = hours ? weekWords(hours.weekly, true, ", ", "; ") : null;
  return words ? `Hours: ${words}` : null;
}

/**
 * The closed row's first line: "Closed today · Opens Mon 8:00 AM", or
 * "Closed now" when GRIDGO does not know when it opens (CEO decision 4,
 * 7 Dec). A shop still on GRIDGO's default hours never set an opening time,
 * so none is said for it either.
 */
export function closedRowTitle(hours: ProfileHours | null, now: Date = new Date()): string {
  if (!hours || hours.usingDefaultHours) return "Closed now";
  return closedHoursLine({ nextOpeningAt: hours.nextOpeningAt }, now);
}

/** "Open till 8 PM" in Davao time, or null when GRIDGO sends no closing time. */
export function openTillWords(hours: Pick<ProfileHours, "isOpenNow" | "closesAt"> | null): string | null {
  if (!hours?.isOpenNow || !hours.closesAt) return null;
  const at = Date.parse(hours.closesAt);
  if (!Number.isFinite(at)) return null;
  const local = new Date(at + DAVAO_OFFSET_MS);
  return `Open till ${clockWords(local.getUTCHours() * 60 + local.getUTCMinutes(), false)}`;
}

/** Whether the profile draws the shop as closed: GRIDGO's hours, else the map's card. */
export function profileClosed(hours: ProfileHours | null, cardClosed: boolean): boolean {
  return hours ? !hours.isOpenNow : cardClosed;
}

/** "Pick up or delivery", "Pick up only" or "Delivery only"; null when neither. */
export function fulfilmentWords(fulfillment: ShopProfile["fulfillment"]): string | null {
  if (fulfillment.pickup && fulfillment.delivery) return "Pick up or delivery";
  if (fulfillment.pickup) return "Pick up only";
  if (fulfillment.delivery) return "Delivery only";
  return null;
}

/** "PDF, Word, JPG, Canva": the files and links the shop takes. */
export function acceptedWords(accepted: string[]): string | null {
  return accepted.length ? accepted.join(", ") : null;
}

/** A service row's price: "from ₱480" over "per pack of 100". */
export function serviceFromWords(service: Pick<ProfileService, "fromPriceMinor" | "unit" | "packageQty">): { price: string; unit: string | null } | null {
  if (service.fromPriceMinor == null) return null;
  const unit = service.unit
    ? service.packageQty && service.packageQty > 1
      ? `per ${service.unit} of ${service.packageQty}`
      : `per ${service.unit}`
    : null;
  return { price: `from ${pinPesos(service.fromPriceMinor)}`, unit };
}

/** A photo's caption: the listing's own name, its service's, or "Shop front". */
export function photoCaption(photo: ProfilePhoto): string {
  if (photo.kind === "shop_front") return "Shop front";
  return photo.listingName ?? photo.serviceName ?? "Photo";
}

/** The photos under a chip; "all" is every photo. */
export function photosFor(photos: ProfilePhoto[], chip: string): ProfilePhoto[] {
  return chip === "all" ? photos : photos.filter((photo) => photo.serviceKey === chip);
}

/** The strip's name: the first name GRIDGO sent, nothing more ("Mara D." → "Mara"). */
export function reviewerFirstName(reviewer: string): string {
  return reviewer.trim().split(/\s+/)[0] ?? reviewer;
}

/** "“Clean print, ready early.”" */
export function quoted(comment: string): string {
  return `“${comment.trim().replace(/^["“]|["”]$/g, "")}”`;
}

/** "2 weeks ago", "1 month ago": a review's age as Image 1 says it. */
export function reviewAge(at: string | null, now: number): string | null {
  const then = at ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(then)) return null;
  const days = Math.floor((now - then) / 86_400_000);
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return ago(days, "day");
  if (days < 30) return ago(Math.floor(days / 7), "week");
  if (days < 365) return ago(Math.max(1, Math.floor(days / 30)), "month");
  return ago(Math.floor(days / 365), "year");
}

/** "32 reviews". */
export function reviewCountWords(count: number): string {
  return `${count} ${count === 1 ? "review" : "reviews"}`;
}

/** "4.8 (32)" for the header, only when GRIDGO shows stars. */
export function headerRating(profile: ShopProfile | null): string | null {
  const summary = profile?.reviews.summary;
  return summary ? `${summary.average.toFixed(1)} (${summary.count})` : null;
}

type JobPrint = { product: "documents" | "plans"; paper: ExpressPaper; planSize: ExpressPlanSize };

/**
 * The bottom bar's job: "Plans A1 · 2 sheets" and "₱80 est." (Image 2).
 * Size only when every file shares it; pages only when GRIDGO counted them;
 * the estimate only when the shop's card carries a total.
 */
export function profileJobWords(
  prints: JobPrint[],
  printedPages: number | null,
  totalMinor: number | null,
): { job: string; estimate: string | null } {
  const plans = prints.some((print) => print.product === "plans");
  const sizes = new Set(prints.map((print) => (plans ? planSizeLabel(print.planSize) : paperLabel(print.paper))));
  const size = prints.length && sizes.size === 1 ? [...sizes][0] : null;
  const what = [plans ? "Plans" : "Documents", size].filter(Boolean).join(" ");
  const count =
    printedPages != null && printedPages > 0
      ? `${printedPages} ${plans ? (printedPages === 1 ? "sheet" : "sheets") : printedPages === 1 ? "page" : "pages"}`
      : null;
  return {
    job: [what, count].filter(Boolean).join(" · "),
    estimate: totalMinor != null ? `${pinPesos(totalMinor)} est.` : null,
  };
}
