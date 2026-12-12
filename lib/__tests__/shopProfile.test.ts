import {
  closedRowTitle,
  hoursChipWords,
  openTillWords,
  parseShopProfile,
  photosFor,
  profileJobWords,
  reviewAge,
  reviewerFirstName,
  serviceFromWords,
  shopProfileOn,
  weeklyHoursLine,
} from "@/lib/shopProfile";
import { closedProfileOf, profileBody, profileOf } from "@/test/shopProfileFixtures";

const NOW = new Date("2026-12-12T02:00:00.000Z");

describe("shop profile read", () => {
  it("is off unless GRIDGO says on", () => {
    expect(shopProfileOn(null)).toBe(false);
    expect(shopProfileOn({})).toBe(false);
    expect(shopProfileOn({ shopProfile: { enabled: false } })).toBe(false);
    expect(shopProfileOn({ shopProfile: { enabled: true } })).toBe(true);
  });

  it("reads the profile and refuses a body that is not one", () => {
    const profile = profileOf();
    expect(profile).toMatchObject({ supplierId: "shop_b", name: "Sample Print Hub", verified: true, accepted: ["PDF", "Canva"] });
    expect(profile.work.samplePhotos).toHaveLength(3);
    expect(profile.reviews.summary?.average).toBe(4.8);
    expect(parseShopProfile({})).toBeNull();
    expect(parseShopProfile({ profile: { name: "No id" } })).toBeNull();
  });

  it("never carries stars, an average or a count under GRIDGO's minimum", () => {
    const profile = closedProfileOf();
    expect(profile.reviews.starsVisible).toBe(false);
    expect(profile.reviews.summary).toBeNull();
    expect(profile.reviews.items.map((row) => row.qualityStars)).toEqual([null, null]);
    expect(profile.reviews.items[0]).toMatchObject({ reviewer: "Carlo M.", comment: "Sharp lines, true to scale.", orderedItem: "Plans" });
  });

  it("drops shop media for a home printer whatever a row carries", () => {
    const profile = profileOf({ printerType: "home", logo: { fileId: "logo1", thumbUrl: "https://x/logo" } });
    expect(profile.home).toBe(true);
    expect(profile.logo).toBeNull();
    expect(profile.work.photos).toEqual([]);
    expect(profile.work.samplePhotos).toEqual([]);
  });
});

describe("shop profile words", () => {
  it("says the week's hours the way Image 1 and Image 2 do", () => {
    const hours = closedProfileOf().hours;
    expect(hoursChipWords(hours)).toBe("Mon–Sat 8 AM–5 PM");
    expect(weeklyHoursLine(hours)).toBe("Hours: Mon–Sat, 8:00 AM–5:00 PM");
  });

  it("says when a closed shop opens only when GRIDGO knows it", () => {
    const hours = closedProfileOf().hours;
    expect(closedRowTitle(hours, NOW)).toBe("Closed today · Opens Mon, Jan 5, 8:00 AM");
    const soon = { ...hours!, nextOpeningAt: "2026-12-14T00:00:00.000Z" };
    expect(closedRowTitle(soon, NOW)).toBe("Closed today · Opens Mon 8:00 AM");
    // Closed by hand or paused: no opening time (CEO decision 4).
    expect(closedRowTitle({ ...hours!, nextOpeningAt: null }, NOW)).toBe("Closed now");
    // Still on GRIDGO's default hours: the shop never set a time.
    expect(closedRowTitle({ ...soon, usingDefaultHours: true }, NOW)).toBe("Closed now");
  });

  it("says Open till in Davao time", () => {
    expect(openTillWords(profileOf().hours)).toBe("Open till 8 PM");
    expect(openTillWords(closedProfileOf().hours)).toBeNull();
  });

  it("prices a service from its unit", () => {
    const [docs, flyers] = profileOf().services;
    expect(serviceFromWords(docs)).toEqual({ price: "from ₱3", unit: "per page" });
    expect(serviceFromWords(flyers)).toEqual({ price: "from ₱480", unit: "per pack of 100" });
    expect(serviceFromWords({ ...docs, fromPriceMinor: null })).toBeNull();
  });

  it("filters photos per chip", () => {
    const photos = profileOf().work.photos;
    expect(photosFor(photos, "all")).toHaveLength(4);
    expect(photosFor(photos, "flyers").map((p) => p.fileId)).toEqual(["ph1", "ph3"]);
    expect(photosFor(photos, "shop_front").map((p) => p.kind)).toEqual(["shop_front"]);
  });

  it("names a reviewer by no more than GRIDGO sent", () => {
    expect(reviewerFirstName("Mara D.")).toBe("Mara");
    expect(reviewerFirstName("Carlo")).toBe("Carlo");
  });

  it("ages a review", () => {
    const now = NOW.getTime();
    expect(reviewAge("2026-11-28T02:00:00.000Z", now)).toBe("2 weeks ago");
    expect(reviewAge("2026-11-01T02:00:00.000Z", now)).toBe("1 month ago");
    expect(reviewAge("2026-12-11T01:00:00.000Z", now)).toBe("Yesterday");
    expect(reviewAge(null, now)).toBeNull();
  });

  it("says the client's job and estimate", () => {
    const plan = { product: "plans" as const, paper: "a4" as const, planSize: "a1" as const };
    expect(profileJobWords([plan], 2, 8000)).toEqual({ job: "Plans A1 · 2 sheets", estimate: "₱80 est." });
    const doc = { product: "documents" as const, paper: "a4" as const, planSize: "a1" as const };
    expect(profileJobWords([doc], 12, null)).toEqual({ job: "Documents A4 · 12 pages", estimate: null });
    expect(profileJobWords([doc, { ...doc, paper: "long" }], null, 4350)).toEqual({ job: "Documents", estimate: "₱43.50 est." });
  });

  it("keeps the body fixture in step with the API document", () => {
    expect(Object.keys(profileBody().profile)).toEqual(
      expect.arrayContaining(["supplierId", "hours", "acceptedFormats", "services", "work", "reviews"]),
    );
  });
});
