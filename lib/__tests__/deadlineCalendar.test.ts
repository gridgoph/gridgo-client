import type { DeadlineDay } from "@/lib/api";
import {
  canStep,
  chosenLabel,
  choiceLabel,
  closeReachedDay,
  daysForShop,
  deadlineFor,
  earliestReadyLine,
  firstAvailable,
  formatEarliestDay,
  SHOP_TIME_ZONE,
  monthGrid,
  monthKeyOf,
  monthName,
  nextMonthWithADay,
  openMonth,
  openingMonth,
  sameDayOrderByLine,
  shiftMonth,
  shopClock,
} from "@/lib/deadlineCalendar";
import type { SeasonWindow } from "@/lib/seasonWindows";

const MARCH = new Date(2026, 2, 9);
const NOW = new Date(2026, 2, 9, 9, 0, 0);

const availability = (entries: Record<string, DeadlineDay["state"]>): DeadlineDay[] =>
  Object.entries(entries).map(([day, state]) => ({ day, state }));

function dayOf(days: ReturnType<typeof monthGrid>, key: string) {
  const found = days.find((day) => day.dayKey === key);
  if (!found) throw new Error(`no cell for ${key}`);
  return found;
}

describe("the month a client picks from", () => {
  const grid = (entries: Record<string, DeadlineDay["state"]> = {}) =>
    monthGrid({ month: MARCH, availability: availability(entries), now: NOW });

  it("is always six rows and starts on a Monday", () => {
    const days = grid();
    expect(days).toHaveLength(42);
    expect(new Date(`${days[0].dayKey}T00:00:00`).getDay()).toBe(1);
  });

  it("offers only the days GRIDGO said it could make", () => {
    const days = grid({
      "2026-03-10": "cannot",
      "2026-03-11": "tight",
      "2026-03-12": "open",
    });
    expect(dayOf(days, "2026-03-10").selectable).toBe(false);
    expect(dayOf(days, "2026-03-11").selectable).toBe(true);
    expect(dayOf(days, "2026-03-12").selectable).toBe(true);
  });

  it("treats a day GRIDGO never answered for as one it cannot make", () => {
    // The window is finite. Past its end the honest answer is not a guess
    // drawn as a choice.
    expect(dayOf(grid(), "2026-03-25").choice).toBe("cannot");
    expect(dayOf(grid(), "2026-03-25").selectable).toBe(false);
  });

  it("never offers a day that has gone, whatever the platform says about it", () => {
    const days = grid({ "2026-03-08": "open" });
    expect(dayOf(days, "2026-03-08").choice).toBe("past");
    expect(dayOf(days, "2026-03-08").selectable).toBe(false);
  });

  it("keeps a neighbouring month's days in the grid but out of reach", () => {
    const days = grid({ "2026-02-25": "open" });
    const february = dayOf(days, "2026-02-25");
    expect(february.inMonth).toBe(false);
    expect(february.selectable).toBe(false);
  });

  it("finds the first day a client could actually choose", () => {
    const days = grid({ "2026-03-09": "cannot", "2026-03-10": "cannot", "2026-03-11": "tight" });
    expect(firstAvailable(days)?.dayKey).toBe("2026-03-11");
    expect(firstAvailable(grid())).toBeNull();
  });
});

describe("what a day is called", () => {
  it("describes what a narrow day costs the client, never how few shops are left", () => {
    // A client is never told how many print something. "Fewer printers free"
    // would be a count by implication.
    // "The shop" in Tight is the one GRIDGO matches, never a count of them.
    for (const label of ["open", "tight", "rush", "cannot"].map((choice) => choiceLabel(choice as "open"))) {
      expect(label).not.toMatch(/shops|printers|presses/i);
      expect(label).not.toMatch(/\d/);
    }
    expect(choiceLabel("open")).toBe("Secured");
    expect(choiceLabel("tight")).toBe("Tight: the shop may decline");
    expect(choiceLabel("rush")).toBe("Rush, costs more");
    expect(choiceLabel("cannot")).toBe("Not possible");
  });
});

describe("the earliest-ready line", () => {
  it("names the day a printer can first have this ready", () => {
    expect(formatEarliestDay("2026-09-23T12:00:00+08:00")).toBe("Wed 23 Sep");
    expect(earliestReadyLine("2026-09-23T12:00:00+08:00")).toBe("Earliest ready: Wed 23 Sep, 12:00 PM.");
    expect(earliestReadyLine("2026-09-23T15:00:00+08:00", "Mon–Sat, 8:00 AM – 5:00 PM")).toBe(
      "Earliest ready: Wed 23 Sep, 3:00 PM. Our team reviews artwork Mon–Sat, 8:00 AM – 5:00 PM.",
    );
  });

  it("says so when nobody in the window can make it", () => {
    expect(earliestReadyLine(null)).toBe(
      "No printer can make this within the next 120 days. Try No rush to see anyone.",
    );
  });
});

describe("the deadline a chosen day means", () => {
  it("is the end of the working day, not the start of it", () => {
    // Somebody picking Friday means by the end of Friday. Midnight quietly
    // asks for Thursday.
    const deadline = new Date(deadlineFor("2026-03-13"));
    expect(deadline.getHours()).toBe(18);
    expect(deadline.getDate()).toBe(13);
  });

  it("says the date back in words a person recognises", () => {
    expect(chosenLabel("2026-03-13")).toContain("March");
    expect(chosenLabel("2026-03-13")).toContain("13");
  });
});

describe("before GRIDGO has answered", () => {
  it("offers the month rather than greying all of it out", () => {
    // An empty availability list reads as "nobody prints this at all", which
    // is a worse lie than offering a date the match then refuses — a refusal
    // at least says why and names the earliest date that works.
    const optimistic = monthGrid({ month: MARCH, availability: openMonth(MARCH), now: NOW });
    expect(dayOf(optimistic, "2026-03-20").selectable).toBe(true);
    // And still never offers a day that has gone.
    expect(dayOf(optimistic, "2026-03-08").selectable).toBe(false);
  });
});

describe("which month to open on", () => {
  it("opens on the month that has something in it, not always this one", () => {
    // A job whose soonest date is next month opened on a page where every day
    // was struck through, which reads as "GRIDGO cannot print this" rather
    // than "not this month" — and gave no clue that moving forward helped.
    const spillover = availability({
      "2026-03-30": "cannot",
      "2026-03-31": "cannot",
      "2026-04-02": "open",
    });
    expect(monthKeyOf(openingMonth(spillover, NOW))).toBe("2026-04");
  });

  it("stays on this month when this month works", () => {
    const soon = availability({ "2026-03-12": "open" });
    expect(monthKeyOf(openingMonth(soon, NOW))).toBe("2026-03");
  });

  it("stays on this month when nothing works at all", () => {
    // Nowhere better to go. The month is honest about being empty and the
    // arrows say there is nothing forward either.
    expect(monthKeyOf(openingMonth([], NOW))).toBe("2026-03");
  });
});

describe("stepping between months", () => {
  const window = availability({ "2026-03-12": "open", "2026-04-20": "open" });

  it("will not go back before this month, because a past date is not a deadline", () => {
    expect(canStep(MARCH, -1, window, NOW)).toBe(false);
    expect(canStep(new Date(2026, 3, 1), -1, window, NOW)).toBe(true);
  });

  it("goes forward only as far as GRIDGO has answered for", () => {
    // Past the window a month would be struck days with nothing behind them.
    expect(canStep(MARCH, 1, window, NOW)).toBe(true);
    expect(canStep(new Date(2026, 3, 1), 1, window, NOW)).toBe(false);
  });

  it("offers no step at all before an answer arrives", () => {
    expect(canStep(MARCH, 1, [], NOW)).toBe(false);
  });

  it("steps by whole months", () => {
    expect(monthKeyOf(shiftMonth(MARCH, 1))).toBe("2026-04");
    expect(monthKeyOf(shiftMonth(MARCH, -1))).toBe("2026-02");
    expect(monthKeyOf(shiftMonth(new Date(2026, 11, 15), 1))).toBe("2027-01");
  });
});

describe("a month with nothing in it", () => {
  it("names the soonest month that has a day", () => {
    // What the captain's screenshot was really showing: a page of unavailable
    // days with no clue that moving forward would help.
    const spillover = availability({ "2026-03-20": "cannot", "2026-04-02": "open" });
    expect(monthKeyOf(nextMonthWithADay(MARCH, spillover, NOW)!)).toBe("2026-04");
    expect(monthName(new Date(2026, 3, 1))).toBe("April");
  });

  it("says nothing when the month on screen already has a day", () => {
    const here = availability({ "2026-03-12": "open", "2026-04-02": "open" });
    expect(nextMonthWithADay(MARCH, here, NOW)).toBeNull();
  });

  it("says nothing when no month in the window has one", () => {
    expect(nextMonthWithADay(MARCH, availability({ "2026-03-20": "cannot" }), NOW)).toBeNull();
    expect(nextMonthWithADay(MARCH, [], NOW)).toBeNull();
  });

  it("does not point back at a day that has gone", () => {
    // A past day is available in the answer and useless as a destination.
    const past = availability({ "2026-03-02": "open", "2026-03-20": "cannot" });
    expect(nextMonthWithADay(MARCH, past, NOW)).toBeNull();
  });
});

describe("the clock", () => {
  it("reads the time where the presses are, not where the phone is", () => {
    // A deadline is a moment in Davao. "By Friday" is exactly the kind of
    // promise that goes wrong by a day when the zones differ.
    const midnightUtc = new Date("2026-03-09T16:30:00.000Z");
    // Manila is UTC+8, so this is half past midnight the next day there.
    expect(shopClock(midnightUtc)).toMatch(/12:30/);
    expect(SHOP_TIME_ZONE).toBe("Asia/Manila");
  });
});

describe("season windows on the month", () => {
  const busy: SeasonWindow = {
    id: "sea_busy",
    name: "Graduation",
    startDate: "2026-03-12",
    endDate: "2026-03-18",
    demandLevel: "Busy",
    message: "Book early.",
    banner: { startDate: "2026-01-29", endDate: "2026-02-12" },
  };
  const peak: SeasonWindow = { ...busy, id: "sea_peak", name: "Recognition day", startDate: "2026-03-14", endDate: "2026-03-14", demandLevel: "Peak" };

  const grid = (entries: Record<string, DeadlineDay["state"]>, seasons = [busy]) =>
    monthGrid({ month: MARCH, availability: availability(entries), now: NOW, seasons });

  it("marks only the days inside a window, both ends included", () => {
    const days = grid({});
    expect(dayOf(days, "2026-03-11").season).toBeNull();
    expect(dayOf(days, "2026-03-12").season?.level).toBe("Busy");
    expect(dayOf(days, "2026-03-18").season?.windows.map((w) => w.id)).toEqual(["sea_busy"]);
    expect(dayOf(days, "2026-03-19").season).toBeNull();
  });

  it("never blocks a date: a season day is exactly as selectable as without it", () => {
    const entries = { "2026-03-12": "open", "2026-03-13": "tight", "2026-03-16": "cannot" } as const;
    const plain = grid(entries, []);
    const shaded = grid(entries);
    expect(shaded.map((day) => [day.dayKey, day.choice, day.selectable])).toEqual(
      plain.map((day) => [day.dayKey, day.choice, day.selectable]),
    );
    expect(dayOf(shaded, "2026-03-12").selectable).toBe(true);
    expect(dayOf(shaded, "2026-03-13").selectable).toBe(true);
  });

  it("joins the track along a week row and breaks it at the row's end", () => {
    const days = grid({});
    // 12 Mar is a Thursday: the track starts there, runs to Sunday the 15th,
    // and picks up again on Monday the 16th.
    expect(dayOf(days, "2026-03-12").season).toMatchObject({ joinsPrevious: false, joinsNext: true });
    expect(dayOf(days, "2026-03-15").season).toMatchObject({ joinsPrevious: true, joinsNext: false });
    expect(dayOf(days, "2026-03-16").season).toMatchObject({ joinsPrevious: false, joinsNext: true });
    expect(dayOf(days, "2026-03-18").season).toMatchObject({ joinsPrevious: true, joinsNext: false });
  });

  it("shades an overlap in the busier level, with both windows named", () => {
    const days = grid({}, [busy, peak]);
    const fourteenth = dayOf(days, "2026-03-14").season;
    expect(fourteenth?.level).toBe("Peak");
    expect(fourteenth?.windows.map((w) => w.id)).toEqual(["sea_busy", "sea_peak"]);
    expect(fourteenth).toMatchObject({ joinsPrevious: false, joinsNext: false });
    expect(dayOf(days, "2026-03-13").season).toMatchObject({ level: "Busy", joinsNext: false });
  });
});

describe("today's last order time", () => {
  const DAY = "2026-11-05";
  const davao = (time: string, day = DAY) => new Date(`${day}T${time}+08:00`);
  const AT = davao("12:30:00").toISOString();
  const open: DeadlineDay[] = [{ day: DAY, state: "open", status: "secured" }];
  const shut: DeadlineDay[] = [{ day: DAY, state: "cannot", status: "not_possible" }];

  it("says the time while it is ahead and today can be picked", () => {
    expect(sameDayOrderByLine({ at: AT, passed: false }, open, davao("12:29:59"))).toBe(
      "Order before 12:30 PM to get it today.",
    );
  });

  it("counts Tight and Rush as today still being on offer", () => {
    const rush: DeadlineDay[] = [{ day: DAY, state: "cannot", status: "rush" }];
    const tight: DeadlineDay[] = [{ day: DAY, state: "tight", status: "tight" }];
    const line = "Order before 12:30 PM to get it today.";
    expect(sameDayOrderByLine({ at: AT, passed: false }, rush, davao("12:00:00"))).toBe(line);
    expect(sameDayOrderByLine({ at: AT, passed: false }, tight, davao("12:00:00"))).toBe(line);
  });

  it("says plainly that today closed once GRIDGO says it has", () => {
    expect(sameDayOrderByLine({ at: AT, passed: true }, shut, davao("12:30:00"))).toBe(
      "Same-day orders closed at 12:30 PM today.",
    );
    // The reported moment, and after hours: still true, still said.
    expect(sameDayOrderByLine({ at: AT, passed: true }, shut, davao("13:35:00"))).toBe(
      "Same-day orders closed at 12:30 PM today.",
    );
    expect(sameDayOrderByLine({ at: AT, passed: true }, shut, davao("21:00:00"))).toBe(
      "Same-day orders closed at 12:30 PM today.",
    );
  });

  it("offers no time before GRIDGO opens, when today cannot be picked yet", () => {
    expect(sameDayOrderByLine({ at: AT, passed: false }, shut, davao("07:30:00"))).toBeNull();
  });

  it("says nothing when no time applies, or on an older API", () => {
    expect(sameDayOrderByLine(null, open, davao("12:00:00"))).toBeNull();
    expect(sameDayOrderByLine(undefined, open, davao("12:00:00"))).toBeNull();
    expect(sameDayOrderByLine({ at: "not a time", passed: false }, open, davao("12:00:00"))).toBeNull();
  });

  it("never contradicts the days on screen", () => {
    // GRIDGO says closed, the days still offer today.
    expect(sameDayOrderByLine({ at: AT, passed: true }, open, davao("12:30:00"))).toBeNull();
    // Reached on this phone, in the moment before the days are shut.
    expect(sameDayOrderByLine({ at: AT, passed: false }, open, davao("12:30:00"))).toBeNull();
    // No entry for today at all.
    expect(sameDayOrderByLine({ at: AT, passed: false }, [], davao("12:00:00"))).toBeNull();
  });

  it("drops an answer about yesterday from a screen left open past midnight", () => {
    const tomorrow = "2026-11-06";
    expect(sameDayOrderByLine({ at: AT, passed: true }, shut, davao("00:00:01", tomorrow))).toBeNull();
  });

  it("names the minute and drops at that minute when the instant carries seconds", () => {
    const at = davao("12:30:27").toISOString();
    expect(sameDayOrderByLine({ at, passed: false }, open, davao("12:29:59"))).toBe(
      "Order before 12:30 PM to get it today.",
    );
    expect(sameDayOrderByLine({ at, passed: false }, open, davao("12:30:00"))).toBeNull();
  });

  it("reads in Davao time wherever the phone is", () => {
    // 12:30 PM in Davao is 04:30 UTC, and the zone of the runner does not matter.
    expect(sameDayOrderByLine({ at: "2026-11-05T04:30:00.000Z", passed: true }, shut, davao("13:35:00"))).toContain(
      "12:30 PM",
    );
  });

  it("says closed once this phone reaches the time and today is shut, whatever passed said", () => {
    expect(sameDayOrderByLine({ at: AT, passed: false }, shut, davao("12:30:00"))).toBe(
      "Same-day orders closed at 12:30 PM today.",
    );
  });

  it("stays quiet on anything but a real passed", () => {
    const odd = { at: AT, passed: "false" } as unknown as { at: string; passed: boolean };
    expect(sameDayOrderByLine(odd, shut, davao("13:00:00"))).toBeNull();
    expect(sameDayOrderByLine(odd, open, davao("12:00:00"))).toBeNull();
  });

  describe("daysForShop", () => {
    const days: DeadlineDay[] = [
      { day: "2026-12-27", state: "cannot", status: "not_possible", reason: "gridgo_closed_sunday" },
      { day: "2026-12-30", state: "tight", status: "rush", readyBy: "2026-12-29T09:00:00.000Z" },
      { day: "2026-12-31", state: "open", status: "secured", readyBy: "2026-12-28T16:00:00.000Z" },
      { day: "2027-01-01", state: "open", status: "secured" },
      { day: "2027-01-02", state: "open", status: "secured" },
    ];
    // On the phone's clock, as `deadlineFor` is: a fixed UTC time falls on another day elsewhere.
    const shop = { status: "secured", earliestReadyBy: new Date(2027, 0, 1).toISOString(), securedReadyBy: new Date(2027, 0, 2, 9).toISOString() };

    it("offers only days this shop can make, each with the shop's own ready time", () => {
      expect(daysForShop(days, shop).map((entry) => [entry.status, entry.reason, entry.readyBy])).toEqual([
        ["not_possible", "gridgo_closed_sunday", undefined],
        ["not_possible", "before_shortest_time", null],
        ["not_possible", "before_shortest_time", null],
        ["tight", null, shop.earliestReadyBy],
        ["secured", null, shop.securedReadyBy],
      ]);
    });

    it("changes nothing when GRIDGO sent no times for the shop", () => {
      expect(daysForShop(days, null)).toBe(days);
      expect(daysForShop(days, { status: "not_possible", earliestReadyBy: null })).toBe(days);
    });
  });

  describe("closeReachedDay", () => {
    const days: DeadlineDay[] = [
      { day: DAY, state: "open", status: "secured", readyBy: "2026-11-05T15:59:00+08:00" },
      { day: "2026-11-06", state: "tight", status: "tight" },
    ];

    it("shuts the day of the last order time and leaves the others alone", () => {
      const [today, tomorrow] = closeReachedDay(days, AT);
      expect(today).toMatchObject({ day: DAY, state: "cannot", status: "not_possible", readyBy: null });
      expect(tomorrow).toBe(days[1]);
    });

    it("finds the day on Davao's calendar, not UTC's", () => {
      // 12:30 AM on the 5th in Davao is still the 4th in UTC.
      const early = davao("00:30:00").toISOString();
      expect(closeReachedDay(days, early)[0].state).toBe("cannot");
    });

    it("leaves the days alone when the time cannot be read", () => {
      expect(closeReachedDay(days, "not a time")).toBe(days);
    });
  });
});
