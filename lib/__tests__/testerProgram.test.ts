import type { TesterProgramState } from "@/lib/api";
import * as testerProgram from "@/lib/testerProgram";
import { FEEDBACK_COOLDOWN_MS, feedbackAllowed, feedbackToShow } from "@/lib/testerProgram";

function tester(overrides: Partial<Extract<TesterProgramState, { enrolled: true }>> = {}): TesterProgramState {
  return {
    enrolled: true,
    app: "client",
    day: 3,
    streak: 3,
    checkedInToday: true,
    runComplete: false,
    stopped: false,
    manilaDate: "2026-11-07",
    nudge: null,
    ...overrides,
  };
}

const at = (iso: string) => Date.parse(iso);

describe("the Day N of 14 run is gone from the phone", () => {
  it("exports no card view, meter, streak line or reminder plan", () => {
    for (const name of ["testerCardView", "meterCells", "streakLabel", "reminderPlan", "TESTER_RUN_DAYS", "TESTER_REMINDER_TYPE"]) {
      expect(testerProgram).not.toHaveProperty(name);
    }
  });
});

describe("feedbackAllowed", () => {
  it("allows the card once today is in, and on a completed run's last day", () => {
    expect(feedbackAllowed(tester())).toBe(true);
    expect(feedbackAllowed(tester({ checkedInToday: false }))).toBe(false);
    expect(feedbackAllowed(tester({ day: 14, streak: 14, runComplete: true, stopped: true }))).toBe(true);
    // Approval wins over completion; a GRIDGO without the field reads as not approved.
    expect(feedbackAllowed(tester({ day: 14, streak: 14, runComplete: true, stopped: true, productionApproved: true }))).toBe(false);
    expect(feedbackAllowed(tester({ day: 14, streak: 14, runComplete: true, stopped: true, productionApproved: false }))).toBe(true);
    expect(feedbackAllowed(tester({ stopped: true, productionApproved: true }))).toBe(false);
  });

  it("never after production approval, nor for a non-tester", () => {
    expect(feedbackAllowed(tester({ stopped: true, runComplete: false }))).toBe(false);
    expect(feedbackAllowed({ enrolled: false })).toBe(false);
    expect(feedbackAllowed(null)).toBe(false);
  });
});

describe("feedbackToShow", () => {
  const now = at("2026-11-07T12:00:00Z");

  it("shows a nudge GRIDGO offers, fresh, and nothing without one", () => {
    expect(feedbackToShow({ trigger: "streak_3" }, null, "u1", now)).toEqual({ trigger: "streak_3", fresh: true });
    expect(feedbackToShow(null, null, "u1", now)).toBeNull();
    expect(feedbackToShow({ trigger: "streak_3" }, null, null, now)).toBeNull();
  });

  it("holds a shown card until it is closed, after GRIDGO stops offering it", () => {
    const held = { userId: "u1", trigger: "streak_3" as const, shownAt: now - 3_600_000, closed: false };
    expect(feedbackToShow(null, held, "u1", now)).toEqual({ trigger: "streak_3", fresh: false });
  });

  it("shows at most one card per 72 hours, and a closed card stays closed", () => {
    const closed = { userId: "u1", trigger: "streak_3" as const, shownAt: now - 3_600_000, closed: true };
    expect(feedbackToShow({ trigger: "completed_order" }, closed, "u1", now)).toBeNull();
    expect(feedbackToShow({ trigger: "completed_order" }, closed, "u1", now - 3_600_000 + FEEDBACK_COOLDOWN_MS)).toEqual({
      trigger: "completed_order",
      fresh: true,
    });
  });

  it("never carries one account's card to another", () => {
    const held = { userId: "u1", trigger: "streak_3" as const, shownAt: now, closed: false };
    expect(feedbackToShow(null, held, "u2", now)).toBeNull();
  });
});

describe("a reminder an older build left in the tray", () => {
  it("is no longer routed to a check-in card; an unknown type opens the inbox", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { parsePushData, pushTargetRoute } = require("@/lib/push");
    expect(pushTargetRoute(parsePushData({ type: "tester_reminder" }))).not.toBe("/(tabs)/home");
  });
});
