import type { HubSchedule } from "@/lib/api";
import { DELIVERY_HOURS_UNKNOWN, deliveryPause, gridgoHoursNow } from "@/lib/gridgoHours";
import { groupFace } from "@/lib/pinGroups";
import { directoryPins, printerPins, unavailableFootLine, unavailablePinLabel, unavailableWords } from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

// gg-e2e-dev-run-e C12 (shots 289, 290) and the review of #568. On Deliver
// outside GRIDGO's hours, gridgo-api answers `closed_now` for a closed shop
// and for an open one alike. The app does not guess: a shop that says itself
// it is closed reads Closed (checked first), the rest read "No delivery now",
// and Pick up is never promised — only offered as the place to look.

// GRIDGO's default week: Mon–Sat 8:00 AM – 5:00 PM, Manila.
const schedule = {
  utcOffsetMinutes: 480,
  week: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1020 })),
} as unknown as HubSchedule;
const manila = (iso: string) => Date.parse(`${iso}+08:00`);
// Monday 7 Dec 2026.
const evening = manila("2026-12-07T19:00:00");
const PAUSE = { opens: "8:00 AM tomorrow", known: true };
const UNKNOWN = { opens: null, known: true };
// Deliver with GRIDGO's hours not loaded (the settings read failed or has not arrived).
const NO_HOURS = DELIVERY_HOURS_UNKNOWN;

describe("when delivery opens", () => {
  it("is read from GRIDGO's schedule, never a fixed hour", () => {
    expect(deliveryPause(schedule, evening)).toEqual({ opens: "8:00 AM tomorrow", known: true });
    expect(deliveryPause(schedule, manila("2026-12-07T06:00:00"))).toEqual({ opens: "8:00 AM", known: true });
    expect(deliveryPause(schedule, manila("2026-12-12T19:00:00"))).toEqual({ opens: "8:00 AM Mon", known: true });
    const late = { ...schedule, week: [{ weekday: 2, opensMinute: 600, closesMinute: 1020 }] } as unknown as HubSchedule;
    expect(deliveryPause(late, evening)).toEqual({ opens: "10:00 AM tomorrow", known: true });
  });

  it("reaches past a three-week closure, with the date", () => {
    const closure = { ...schedule, closures: [{ startDay: "2026-12-08", endDay: "2026-12-27" }] } as unknown as HubSchedule;
    expect(deliveryPause(closure, evening)).toEqual({ opens: "8:00 AM Mon, Dec 28", known: true });
    const ninety = { ...schedule, closures: [{ startDay: "2026-12-08", endDay: "2027-03-07" }] } as unknown as HubSchedule;
    expect(deliveryPause(ninety, evening)).toEqual({ opens: "8:00 AM Mon, Mar 8", known: true });
  });

  it("says no time when no opening is found, and nothing while open or without hours", () => {
    const shut = { ...schedule, closures: [{ startDay: "2026-12-01", endDay: "2027-12-31" }] } as unknown as HubSchedule;
    expect(deliveryPause(shut, evening)).toEqual({ opens: null, known: true });
    expect(deliveryPause(schedule, manila("2026-12-07T10:00:00"))).toBeNull();
    expect(gridgoHoursNow(schedule, manila("2026-12-07T10:00:00"))).toEqual({ open: true, closesMinute: 1020 });
    expect(deliveryPause(null, evening)).toBeNull();
  });
});

describe("a Deliver map while GRIDGO's delivery is not running", () => {
  const greyed = printerCard({ supplierId: "lovis", name: "Lovis", expressAvailable: false, unavailableReason: "closed_now", selectable: false });
  const said = (card: typeof greyed, pause: typeof PAUSE | typeof UNKNOWN) =>
    printerPins([card], { selectedId: null, areas: {}, minimumMinor: null, pause })[0];

  it("labels an ambiguous shop No delivery now, never Closed and never open", () => {
    expect(said(greyed, PAUSE).label).toBe("No delivery now");
    expect(said(greyed, PAUSE).open).toBe(false);
    expect(said(greyed, PAUSE).title).toBe(
      "Lovis, can't take this Express order. Delivery opens at 8:00 AM tomorrow. Switch to Pick up to see which shops can take it now.",
    );
    expect(said(greyed, UNKNOWN).label).toBe("No delivery now");
    const location = { supplierId: "lovis", name: "Lovis", printerType: "shop", barangay: null, location: { lat: 7.07, lng: 125.61 }, availability: "closed_now" };
    expect(directoryPins([location] as never, {}, PAUSE)[0].label).toBe("No delivery now");
    const listed = printerCard({ supplierId: "dara", selectable: false, isOpenNow: true, openStatus: "open" });
    expect(said(listed, PAUSE).label).toBe("No delivery now");
  });

  it("keeps Closed for a shop that says itself it is closed or paused, checked first", () => {
    for (const own of [{ isOpenNow: false }, { openStatus: "closed" }, { openStatus: "paused" }]) {
      const shut = { ...greyed, ...own } as typeof greyed;
      expect(unavailablePinLabel(shut, PAUSE)).toBe("Closed");
      expect(unavailableWords(shut, PAUSE)).toBe("Closed now");
      expect(said(printerCard({ supplierId: "s", selectable: false, ...own }), PAUSE).label).toBe("Closed");
    }
  });

  it("says when delivery opens and where to look, never that Pick up works", () => {
    expect(unavailableWords(greyed, PAUSE)).toBe("Delivery opens at 8:00 AM tomorrow. Switch to Pick up to see which shops can take it now.");
    expect(unavailableFootLine(2, PAUSE)).toBe("Delivery opens at 8:00 AM tomorrow. Switch to Pick up to see which shops can take it now.");
    expect(unavailableFootLine(2, UNKNOWN)).toBe("Delivery is not running now. Switch to Pick up to see which shops can take it now.");
    // A delivery already placed keeps its mode: no invitation to switch.
    expect(unavailableFootLine(2, PAUSE, false)).toBe("Delivery opens at 8:00 AM tomorrow.");
    for (const line of [unavailableWords(greyed, PAUSE), unavailableFootLine(2, UNKNOWN)]) {
      expect(line).not.toMatch(/available now|Closed/);
    }
  });

  it("keeps Closed when delivery is not the question", () => {
    expect(printerPins([greyed], { selectedId: null, areas: {}, minimumMinor: null })[0].label).toBe("Closed");
    expect(unavailableWords(greyed)).toBe("Closed now");
    expect(unavailableFootLine(2)).toBe("2 shops near you are on the map, but can't take this Express order. Tap one to see why.");
  });

  it("carries the same label and count onto a group", () => {
    const pins = printerPins(
      [greyed, { ...greyed, supplierId: "dara", name: "Dara" }],
      { selectedId: null, areas: {}, minimumMinor: null, pause: PAUSE },
    );
    const face = groupFace(pins, [0, 1]);
    expect(face.label).toBe("No delivery now");
    expect(face.title).toBe("2 shops here, no delivery now, double tap to zoom");
    const mixed = printerPins(
      [greyed, { ...greyed, supplierId: "shut", isOpenNow: false } as typeof greyed],
      { selectedId: null, areas: {}, minimumMinor: null, pause: PAUSE },
    );
    expect(groupFace(mixed, [0, 1]).label).toBe("Not available");
  });
});

// Second review of #568: with no hours loaded, the app cannot say delivery
// is off or when it opens, and a closed_now shop may be open. It is neither
// Closed nor No delivery now: "Unavailable now", and the foot gives no time.
describe("a Deliver map with GRIDGO's hours not loaded", () => {
  const greyed = printerCard({ supplierId: "lovis", name: "Lovis", expressAvailable: false, unavailableReason: "closed_now", selectable: false });

  it("labels an ambiguous shop Unavailable now, never Closed", () => {
    expect(unavailablePinLabel(greyed, NO_HOURS)).toBe("Unavailable now");
    expect(printerPins([greyed], { selectedId: null, areas: {}, minimumMinor: null, pause: NO_HOURS })[0].label).toBe("Unavailable now");
    const location = { supplierId: "lovis", name: "Lovis", printerType: "shop", barangay: null, location: { lat: 7.07, lng: 125.61 }, availability: "closed_now" };
    expect(directoryPins([location] as never, {}, NO_HOURS)[0].label).toBe("Unavailable now");
    const listed = printerCard({ supplierId: "dara", selectable: false });
    expect(printerPins([listed], { selectedId: null, areas: {}, minimumMinor: null, pause: NO_HOURS })[0].label).toBe("Unavailable now");
  });

  it("keeps Closed only for a shop that says it is closed or paused", () => {
    expect(unavailablePinLabel({ ...greyed, openStatus: "paused" } as typeof greyed, NO_HOURS)).toBe("Closed");
  });

  it("says delivery is not available right now, with no time, and where to look", () => {
    const line = "Delivery is not available right now. Switch to Pick up to see which shops can take it now.";
    expect(unavailableFootLine(2, NO_HOURS)).toBe(line);
    expect(unavailableWords(greyed, NO_HOURS)).toBe(line);
    expect(unavailableFootLine(2, NO_HOURS, false)).toBe("Delivery is not available right now.");
  });
});
