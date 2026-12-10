import { walkLine } from "@/lib/acceptFirst";
import { pickupWalkWords, WALK_TIME_MAX_METERS } from "@/lib/express";
import { comingLine } from "@/lib/orderTracker";
import {
  allShopsClosed,
  cardFacts,
  earliestOpeningLabel,
  noShopNotice,
  panelActionState,
  walkWords,
} from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

const NOW = new Date("2026-12-08T22:30:00+08:00");

describe("Express distance and walking time rule", () => {
  it("shows walk time for short pick-up walks under 1 km", () => {
    expect(WALK_TIME_MAX_METERS).toBe(1000);
    expect(pickupWalkWords({ fulfilment: "pickup", distanceMeters: 350, walkingTimeMinutes: 4 })).toBe("4 min walk");
    expect(pickupWalkWords({ fulfilment: "pickup", distanceMeters: 999, walkingTimeMinutes: 12 })).toBe("12 min walk");
    const nearShop = printerCard({ distanceMeters: 350, walkingTimeMinutes: 4, jobsAhead: 0, readyAt: null });
    expect(cardFacts(nearShop, "pickup", NOW)).toBe("350 m · 4 min walk · No line");
    expect(walkLine({ distanceMeters: 450, walkingTimeMinutes: 6 })).toBe("450 m · 6 min walk");
  });

  it("shows distance only and never a walking time at 1 km or farther (e.g. 5.2 km)", () => {
    expect(pickupWalkWords({ fulfilment: "pickup", distanceMeters: 1000, walkingTimeMinutes: 13 })).toBeNull();
    expect(pickupWalkWords({ fulfilment: "pickup", distanceMeters: 5200, walkingTimeMinutes: 65 })).toBeNull();
    expect(walkWords(65, 5200)).toBeNull();
    expect(walkWords(65)).toBeNull();

    const farShop = printerCard({ distanceMeters: 5200, walkingTimeMinutes: 65, jobsAhead: 1, readyAt: null });
    const facts = cardFacts(farShop, "pickup", NOW);
    expect(facts).toBe("5.2 km · 1 in line");
    expect(facts).not.toMatch(/min walk/i);
    expect(walkLine({ distanceMeters: 5200, walkingTimeMinutes: 65 })).toBe("5.2 km");
    expect(comingLine("Sample Print Hub", 65, 5200)).toBe("Sample Print Hub knows you're coming");
  });

  it("uses one exact threshold across cards, walkLine and comingLine", () => {
    // 950 m with a 13 min routed walk exceeds the 12 min cap everywhere.
    const routed = printerCard({ distanceMeters: 950, walkingTimeMinutes: 13, jobsAhead: 0, readyAt: null });
    expect(cardFacts(routed, "pickup", NOW)).toBe("950 m · No line");
    expect(walkLine({ distanceMeters: 950, walkingTimeMinutes: 13 })).toBe("950 m");
    expect(comingLine("Sample Print Hub", 13, 950)).toBe("Sample Print Hub knows you're coming");

    // 950 m within 12 min shows on both cards and comingLine.
    const short = printerCard({ distanceMeters: 950, walkingTimeMinutes: 12, jobsAhead: 0, readyAt: null });
    expect(cardFacts(short, "pickup", NOW)).toBe("950 m · 12 min walk · No line");
    expect(comingLine("Sample Print Hub", 12, 950)).toBe("Sample Print Hub knows you're coming · ~12 min walk");

    // At 1000 m, even a 10 min walk is omitted everywhere.
    expect(pickupWalkWords({ fulfilment: "pickup", distanceMeters: 1000, walkingTimeMinutes: 10 })).toBeNull();
    expect(comingLine("Sample Print Hub", 10, 1000)).toBe("Sample Print Hub knows you're coming");
  });

  it("never shows a walking time for delivery, even for short distances", () => {
    expect(pickupWalkWords({ fulfilment: "delivery", distanceMeters: 250, walkingTimeMinutes: 3 })).toBeNull();
    const nearShop = printerCard({ distanceMeters: 250, walkingTimeMinutes: 3, jobsAhead: 1, readyAt: null });
    expect(cardFacts(nearShop, "delivery", NOW)).toBe("250 m · 1 in line");
  });
});

describe("night and no-shop states", () => {
  const closed = (id: string, nextOpeningAt?: string | null) =>
    printerCard({
      supplierId: id,
      expressAvailable: false,
      unavailableReason: "closed_now",
      selectable: false,
      isOpenNow: false,
      openStatus: "closed",
      nextOpeningAt: nextOpeningAt ?? null,
    });

  it("detects when every greyed shop is closed and picks the earliest future opening time", () => {
    const cards = [
      closed("s1", "2026-12-09T09:00:00+08:00"),
      closed("s2", "2026-12-09T08:00:00+08:00"),
      closed("s3", "2026-12-08T08:00:00+08:00"),
    ];
    expect(allShopsClosed(cards)).toBe(true);
    expect(earliestOpeningLabel(cards, NOW)).toBe("tomorrow, 8:00 AM");
    expect(noShopNotice({ greyed: cards, pause: null, canSwitch: false, now: NOW })).toEqual({
      title: "Nearby shops are closed",
      body: "First shop opens tomorrow, 8:00 AM. Order the regular way to schedule it.",
    });
  });

  it("reads hours.nextOpeningAt when top-level nextOpeningAt is absent, and falls back honestly when none is sent", () => {
    const withNested = [
      {
        ...closed("s1", null),
        hours: { isOpenNow: false, temporarilyClosed: false, nextOpeningAt: "2026-12-09T07:30:00+08:00", today: null, week: [] },
      },
    ];
    expect(earliestOpeningLabel(withNested, NOW)).toBe("tomorrow, 7:30 AM");

    const withoutOpening = [closed("s1", null), closed("s2", null)];
    expect(earliestOpeningLabel(withoutOpening, NOW)).toBeNull();
    expect(noShopNotice({ greyed: withoutOpening, pause: null, canSwitch: false, now: NOW })).toEqual({
      title: "Nearby shops are closed",
      body: "No shop near you is open for Express right now. Order the regular way to schedule it.",
    });
  });

  it("keeps delivery-pause wording when delivery is outside GRIDGO hours", () => {
    const cards = [closed("s1", "2026-12-09T08:00:00+08:00")];
    expect(
      noShopNotice({ greyed: cards, pause: { opens: "8:00 AM tomorrow", known: true }, canSwitch: true, now: NOW }),
    ).toEqual({
      title: "No printer can take this Express order",
      body: "Delivery opens at 8:00 AM tomorrow. Switch to Pick up to see which shops can take it now.",
    });
  });

  it("never produces 'Show 0 printers' or 'Show 0 print shops' in Sort or Filters", () => {
    // Searching state from client#546 / PR #547 stays untouched.
    expect(
      panelActionState({ kind: "filters", settled: false, totalAvailable: 0, matchingCount: 0, hasActiveFilters: false, canOrderRegular: true }),
    ).toEqual({ mode: "searching", label: "Show printers", disabled: false });
    expect(
      panelActionState({ kind: "sort", settled: false, totalAvailable: 0, matchingCount: 0, hasActiveFilters: false, canOrderRegular: true }),
    ).toEqual({ mode: "searching", label: "Show print shops", disabled: false });

    // Night / zero open shops: offer regular order or Back to map, never 0.
    const nightFilters = panelActionState({
      kind: "filters",
      settled: true,
      totalAvailable: 0,
      matchingCount: 0,
      hasActiveFilters: false,
      canOrderRegular: true,
    });
    expect(nightFilters).toEqual({ mode: "regular", label: "Order the regular way", disabled: false });
    expect(nightFilters.label).not.toMatch(/Show 0/);

    const nightSort = panelActionState({
      kind: "sort",
      settled: true,
      totalAvailable: 0,
      matchingCount: 0,
      hasActiveFilters: false,
      canOrderRegular: true,
    });
    expect(nightSort).toEqual({ mode: "regular", label: "Order the regular way", disabled: false });

    const nightNoRegular = panelActionState({
      kind: "filters",
      settled: true,
      totalAvailable: 0,
      matchingCount: 0,
      hasActiveFilters: false,
      canOrderRegular: false,
    });
    expect(nightNoRegular).toEqual({ mode: "close", label: "Back to map", disabled: false });

    // Filters hide every open printer: clearly disabled instead of "Show 0 printers".
    const filteredEmpty = panelActionState({
      kind: "filters",
      settled: true,
      totalAvailable: 3,
      matchingCount: 0,
      hasActiveFilters: true,
      canOrderRegular: false,
    });
    expect(filteredEmpty).toEqual({ mode: "empty_filters", label: "No matching printers", disabled: true });

    // Open printers available: positive count.
    expect(
      panelActionState({ kind: "filters", settled: true, totalAvailable: 3, matchingCount: 1, hasActiveFilters: true, canOrderRegular: false }),
    ).toEqual({ mode: "show", label: "Show 1 printer", disabled: false });
    expect(
      panelActionState({ kind: "sort", settled: true, totalAvailable: 3, matchingCount: 3, hasActiveFilters: false, canOrderRegular: false }),
    ).toEqual({ mode: "show", label: "Show 3 print shops", disabled: false });
  });
});
