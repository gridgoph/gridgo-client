import {
  acceptWords,
  answerWords,
  BAD_TAGS,
  barShare,
  GOOD_TAGS,
  kindLine,
  offersProblemReport,
  parseShopRatings,
  queueWords,
  ratingBody,
  ratingTags,
  reviewDate,
  reviewText,
  starWord,
} from "@/lib/shopRatings";

describe("rating after pickup", () => {
  it("offers GRIDGO's exact tag groups by stars", () => {
    expect(ratingTags(5)).toEqual(["Accepted fast", "Clear print", "Ready on time", "Friendly", "Good value", "Easy to find"]);
    expect(ratingTags(4)).toBe(GOOD_TAGS);
    expect(ratingTags(3)).toEqual(["Faded print", "Wrong settings", "Slow to accept", "Not ready on time", "Rude", "Hard to find"]);
    expect(ratingTags(1)).toBe(BAD_TAGS);
  });

  it("names each score and points 1–3 stars at a problem report", () => {
    expect(starWord(5)).toBe("Great");
    expect(starWord(2)).toBe("Not good");
    expect(starWord(0)).toBe("");
    expect(offersProblemReport(3)).toBe(true);
    expect(offersProblemReport(4)).toBe(false);
    expect(offersProblemReport(0)).toBe(false);
  });

  it("sends tags as a list, never inside the comment", () => {
    expect(ratingBody(5, ["Clear print", "Rude", "Accepted fast"], "  Ready before I got there. ")).toEqual({
      qualityStars: 5,
      speedStars: 5,
      valueStars: 5,
      tags: ["Accepted fast", "Clear print"],
      comment: "Ready before I got there.",
    });
    expect(ratingBody(2, [], "")).toEqual({ qualityStars: 2, speedStars: 2, valueStars: 2 });
  });

  it("keeps tags in the comment for a group's private feedback", () => {
    expect(ratingBody(2, ["Faded print"], "Pages 3 and 4", "comment")).toEqual({
      qualityStars: 2,
      speedStars: 2,
      valueStars: 2,
      comment: "Tags: Faded print\nPages 3 and 4",
    });
  });
});

const SAMPLE = {
  summary: {
    average: 4.8,
    count: 126,
    starBars: [
      { stars: 5, count: 110 },
      { stars: 4, count: 12 },
      { stars: 3, count: 2 },
      { stars: 2, count: 1 },
      { stars: 1, count: 1 },
    ],
    acceptRate: { windowDays: 30, offered: 100, accepted: 94, declined: 4, timedOut: 2, rate: 0.94 },
    averageAnswerSeconds: 20,
    jobsAhead: 2,
    topTags: [
      { tag: "Clear print", count: 58 },
      { tag: "Accepted fast", count: 41 },
      { tag: "Friendly", count: 22 },
    ],
    latestReview: {
      reviewer: "Ana T.",
      qualityStars: 5,
      tags: ["Clear print", "Accepted fast"],
      comment: null,
      createdAt: "2026-11-28T10:00:00.000Z",
    },
  },
};

describe("shop ratings summary", () => {
  it("reads GRIDGO's summary", () => {
    const summary = parseShopRatings(SAMPLE);
    expect(summary?.average).toBe(4.8);
    expect(summary?.starBars.map((bar) => bar.stars)).toEqual([5, 4, 3, 2, 1]);
    expect(summary?.acceptRate).toBe(0.94);
    expect(summary?.topTags).toHaveLength(3);
    expect(summary?.latestReview?.reviewer).toBe("Ana T.");
  });

  it("shows nothing under five reviews or on a shape it cannot read", () => {
    expect(parseShopRatings({ summary: null })).toBeNull();
    expect(parseShopRatings(null)).toBeNull();
    expect(parseShopRatings({ summary: { average: "4.8" } })).toBeNull();
  });

  it("fills missing bars with zero and missing metrics with null", () => {
    const summary = parseShopRatings({ summary: { average: 4, count: 5, starBars: [{ stars: 4, count: 5 }] } });
    expect(summary?.starBars).toEqual([
      { stars: 5, count: 0 },
      { stars: 4, count: 5 },
      { stars: 3, count: 0 },
      { stars: 2, count: 0 },
      { stars: 1, count: 0 },
    ]);
    expect(summary?.acceptRate).toBeNull();
    expect(summary?.latestReview).toBeNull();
  });

  it("words the facts the way the panel shows them", () => {
    expect(acceptWords(0.94)).toBe("94% of orders");
    expect(acceptWords(null)).toBe("—");
    expect(answerWords(20)).toBe("~20 s");
    expect(answerWords(130)).toBe("~2 min");
    expect(answerWords(null)).toBe("—");
    expect(queueWords(2)).toBe("2 ahead");
    expect(queueWords(0)).toBe("None ahead");
    expect(barShare(110, 126)).toBeCloseTo(0.873, 2);
    expect(barShare(1, 0)).toBe(0);
    expect(kindLine({ home: false, verified: true, open: true })).toBe("Shop · Verified · Open now");
    expect(kindLine({ home: true, verified: false, open: false })).toBe("Home · Closed now");
  });

  it("says the latest review, falling back to its tags when the comment was withheld", () => {
    const latest = parseShopRatings(SAMPLE)?.latestReview ?? null;
    expect(reviewText(latest)).toBe("Clear print, accepted fast.");
    expect(reviewText(latest && { ...latest, comment: "Ready before I got there." })).toBe("Ready before I got there.");
    expect(reviewText(null)).toBeNull();
    const now = Date.parse("2026-11-30T09:00:00.000Z");
    expect(reviewDate("2026-11-30T08:00:00.000Z", now)).toBe("Today");
    expect(reviewDate("2026-11-29T08:00:00.000Z", now)).toBe("Yesterday");
    expect(reviewDate("2026-11-28T08:00:00.000Z", now)).toBe("2 days ago");
    expect(reviewDate(null, now)).toBeNull();
  });
});
