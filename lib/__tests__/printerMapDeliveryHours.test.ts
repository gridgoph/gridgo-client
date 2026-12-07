import type { HubSchedule } from "@/lib/api";
import { deliveryOpensWords, gridgoHoursNow } from "@/lib/gridgoHours";
import { directoryPins, printerPins, unavailableFootLine, unavailableWords } from "@/lib/printerMap";
import { printerCard } from "@/test/whoPrintsFixtures";

// gg-e2e-dev-run-e C12 (shots 289, 290): on Deliver outside GRIDGO's hours,
// gridgo-api lists every shop as `closed_now`, and the map called two shops
// open all day "Closed". Riders deliver only in GRIDGO's own hours
// (`settings.operatingHours`), so that schedule says when delivery opens.

// GRIDGO's default week: Mon–Sat 8:00 AM – 5:00 PM, Manila.
const schedule = {
  utcOffsetMinutes: 480,
  week: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1020 })),
} as unknown as HubSchedule;
const manila = (iso: string) => Date.parse(`${iso}+08:00`);
// Monday 7 Dec 2026.
const evening = manila("2026-12-07T19:00:00");
const dawn = manila("2026-12-07T06:00:00");
const saturdayNight = manila("2026-12-12T19:00:00");

describe("when delivery opens", () => {
  it("is read from GRIDGO's schedule, never a fixed hour", () => {
    expect(deliveryOpensWords(schedule, evening)).toBe("8:00 AM tomorrow");
    expect(deliveryOpensWords(schedule, dawn)).toBe("8:00 AM");
    expect(deliveryOpensWords(schedule, saturdayNight)).toBe("8:00 AM Mon");
    const late = { ...schedule, week: [{ weekday: 2, opensMinute: 600, closesMinute: 1020 }] } as unknown as HubSchedule;
    expect(deliveryOpensWords(late, evening)).toBe("10:00 AM tomorrow");
  });

  it("says nothing while GRIDGO is open, or when it sent no hours", () => {
    expect(deliveryOpensWords(schedule, manila("2026-12-07T10:00:00"))).toBeNull();
    expect(gridgoHoursNow(schedule, manila("2026-12-07T10:00:00"))).toEqual({ open: true, closesMinute: 1020 });
    expect(deliveryOpensWords(null, evening)).toBeNull();
  });
});

describe("a Deliver map while GRIDGO is closed", () => {
  const greyed = printerCard({ supplierId: "lovis", name: "Lovis", expressAvailable: false, unavailableReason: "closed_now", selectable: false });

  it("never labels the shop Closed", () => {
    const [pin] = printerPins([greyed], { selectedId: null, areas: {}, minimumMinor: null, deliveryOpens: "8:00 AM tomorrow" });
    expect(pin.label).toBe("No delivery");
    expect(pin.title).toBe("Lovis, can't take this Express order. Delivery opens at 8:00 AM tomorrow.");
    const listed = printerCard({ supplierId: "dara", selectable: false, isOpenNow: true, openStatus: "open" });
    expect(printerPins([listed], { selectedId: null, areas: {}, minimumMinor: null, deliveryOpens: "8:00 AM tomorrow" })[0].label).toBe("No delivery");
    const location = { supplierId: "lovis", name: "Lovis", printerType: "shop", barangay: null, location: { lat: 7.07, lng: 125.61 }, availability: "closed_now" };
    expect(directoryPins([location] as never, {}, "8:00 AM tomorrow")[0].label).toBe("No delivery");
  });

  it("says when delivery opens and that pick up works now", () => {
    expect(unavailableWords(greyed, "8:00 AM tomorrow")).toBe("Delivery opens at 8:00 AM tomorrow.");
    expect(unavailableFootLine(2, "8:00 AM tomorrow")).toBe("Delivery opens at 8:00 AM tomorrow. Pick up is available now.");
  });

  it("keeps Closed for a shop that is closed when delivery is not the reason", () => {
    expect(printerPins([greyed], { selectedId: null, areas: {}, minimumMinor: null })[0].label).toBe("Closed");
    expect(unavailableWords(greyed)).toBe("Closed now");
    const shut = printerCard({ supplierId: "shut", selectable: false, isOpenNow: false, openStatus: "closed" });
    expect(printerPins([shut], { selectedId: null, areas: {}, minimumMinor: null, deliveryOpens: "8:00 AM tomorrow" })[0].label).toBe("Closed");
    expect(unavailableFootLine(2)).toBe("2 shops near you are on the map, but can't take this Express order. Tap one to see why.");
  });
});
