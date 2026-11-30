/**
 * Shop ratings (report 18CA1296, gridgo-api `docs/SHOP_RATINGS_API.md`): the
 * rating a client gives after pickup, and the private summary of a shop's
 * ratings on the map. Rules only; the screens draw what these return.
 */

/** Tags a 4–5 star rating offers, in GRIDGO's order. GRIDGO refuses any other. */
export const GOOD_TAGS = ["Accepted fast", "Clear print", "Ready on time", "Friendly", "Good value", "Easy to find"] as const;
/** Tags a 1–3 star rating offers. */
export const BAD_TAGS = ["Faded print", "Wrong settings", "Slow to accept", "Not ready on time", "Rude", "Hard to find"] as const;

/** Tags the stars invite: what went well at four and five, what went wrong below. */
export function ratingTags(stars: number): readonly string[] {
  return stars >= 4 ? GOOD_TAGS : BAD_TAGS;
}

/** The word under the stars. */
export function starWord(stars: number): string {
  return ["", "Bad", "Not good", "Okay", "Good", "Great"][Math.min(5, Math.max(0, Math.round(stars)))] ?? "";
}

/** 1–3 stars also point at a problem report: a reprint or refund is a separate thing. */
export function offersProblemReport(stars: number): boolean {
  return stars >= 1 && stars <= 3;
}

export const RATING_COMMENT_MAX = 500;

export type RatingBody = {
  qualityStars: number;
  speedStars: number;
  valueStars: number;
  tags?: string[];
  comment?: string;
};

/**
 * The review body: one row of stars stands for quality, speed and value
 * alike, and the tags travel as a list so GRIDGO can count them per shop.
 * A group's private feedback route takes no tag list, so `tagsIn: "comment"`
 * keeps them in the comment the way it always has.
 */
export function ratingBody(
  stars: number,
  tags: string[],
  comment = "",
  tagsIn: "list" | "comment" = "list",
): RatingBody {
  const score = Math.min(5, Math.max(1, Math.round(stars)));
  const allowed = ratingTags(score);
  const picked = allowed.filter((tag) => tags.includes(tag));
  const note = comment.trim().slice(0, RATING_COMMENT_MAX);
  const body: RatingBody = { qualityStars: score, speedStars: score, valueStars: score };
  if (tagsIn === "list") {
    if (picked.length) body.tags = picked;
    if (note) body.comment = note;
    return body;
  }
  const text = [picked.length ? `Tags: ${picked.join(", ")}` : "", note].filter(Boolean).join("\n");
  if (text) body.comment = text;
  return body;
}

export type ShopRatingSummary = {
  average: number;
  count: number;
  /** 5 down to 1, always five rows. */
  starBars: { stars: number; count: number }[];
  acceptRate: number | null;
  averageAnswerSeconds: number | null;
  jobsAhead: number | null;
  topTags: { tag: string; count: number }[];
  latestReview: {
    reviewer: string;
    qualityStars: number;
    tags: string[];
    comment: string | null;
    createdAt: string | null;
  } | null;
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * `GET /shops/:supplierId/ratings`. `{summary: null}` (under five reviews) and
 * anything unreadable are null: the panel then draws no stars at all.
 */
export function parseShopRatings(raw: unknown): ShopRatingSummary | null {
  const summary = (raw as { summary?: unknown } | null)?.summary as Record<string, unknown> | null | undefined;
  if (!summary || typeof summary !== "object") return null;
  const average = num(summary.average);
  const count = num(summary.count);
  if (average == null || count == null || count < 1) return null;
  const bars = Array.isArray(summary.starBars) ? (summary.starBars as Record<string, unknown>[]) : [];
  const starBars = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: num(bars.find((row) => row?.stars === stars)?.count) ?? 0,
  }));
  const accept = summary.acceptRate as Record<string, unknown> | null | undefined;
  const tags = Array.isArray(summary.topTags) ? (summary.topTags as Record<string, unknown>[]) : [];
  const latest = summary.latestReview as Record<string, unknown> | null | undefined;
  return {
    average,
    count,
    starBars,
    acceptRate: num(accept?.rate),
    averageAnswerSeconds: num(summary.averageAnswerSeconds),
    jobsAhead: num(summary.jobsAhead),
    topTags: tags
      .filter((row) => typeof row?.tag === "string" && num(row.count) != null)
      .slice(0, 3)
      .map((row) => ({ tag: row.tag as string, count: row.count as number })),
    latestReview:
      latest && typeof latest === "object"
        ? {
            reviewer: typeof latest.reviewer === "string" && latest.reviewer.trim() ? latest.reviewer : "Client",
            qualityStars: num(latest.qualityStars) ?? 0,
            tags: Array.isArray(latest.tags) ? latest.tags.filter((tag): tag is string => typeof tag === "string") : [],
            comment: typeof latest.comment === "string" && latest.comment.trim() ? latest.comment.trim() : null,
            createdAt: typeof latest.createdAt === "string" ? latest.createdAt : null,
          }
        : null,
  };
}

/** A star bar's filled share, 0–1. */
export function barShare(count: number, total: number): number {
  return total > 0 ? Math.min(1, Math.max(0, count / total)) : 0;
}

/** "126 ratings". */
export function ratingsCountWords(count: number): string {
  return `${count} ${count === 1 ? "rating" : "ratings"}`;
}

/** "94% of orders"; a dash when no offer was answered in the window. */
export function acceptWords(rate: number | null): string {
  return rate == null ? "—" : `${Math.round(rate * 100)}% of orders`;
}

/** "~20 s", "~2 min". */
export function answerWords(seconds: number | null): string {
  if (seconds == null || seconds < 0) return "—";
  if (seconds < 60) return `~${Math.max(1, Math.round(seconds))} s`;
  return `~${Math.round(seconds / 60)} min`;
}

/** "2 ahead", "None ahead". GRIDGO's own line, not walk-ins. */
export function queueWords(jobsAhead: number | null): string {
  if (jobsAhead == null) return "—";
  return jobsAhead <= 0 ? "None ahead" : `${jobsAhead} ahead`;
}

/** What the latest review says: its comment, else its tags as a sentence. */
export function reviewText(review: ShopRatingSummary["latestReview"]): string | null {
  if (!review) return null;
  if (review.comment) return review.comment;
  if (!review.tags.length) return null;
  const line = review.tags.join(", ").toLowerCase();
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

const DAY = 24 * 60 * 60_000;

/** "Today", "Yesterday", "2 days ago", then the date. */
export function reviewDate(at: string | null, now: number): string | null {
  const then = at ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(then)) return null;
  const days = Math.floor((now - then) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(then).toLocaleDateString("en-PH", { day: "numeric", month: "short", timeZone: "Asia/Manila" });
}

/** "Shop · Verified · Open now". */
export function kindLine(input: { home: boolean; verified: boolean; open: boolean }): string {
  return [input.home ? "Home" : "Shop", input.verified ? "Verified" : null, input.open ? "Open now" : "Closed now"]
    .filter(Boolean)
    .join(" · ");
}
