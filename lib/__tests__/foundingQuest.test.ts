import type { FoundingTester, HomeSummary, TesterInvites } from "@/lib/api";
import {
  DURIAN_TAP_LINE,
  MT_APO_TAP_LINE,
  QUEST_COMPLETE_BUBBLE_LINES,
  QUEST_LEVELS,
  QUEST_WALKERS,
  XENO_COMBO_BADGE,
  XENO_COMBO_LINE,
  XENO_TAP_LINES,
  acknowledgeQuestMoment,
  bubbleLinesFor,
  currentQuestLevel,
  evaluateQuestMoments,
  hasBugReportBonus,
  hasFriendJoinedBonus,
  levelCardBadge,
  questLevelAction,
  questStage,
  questSteps,
  streetMetrics,
  xenoTapOutcome,
  type QuestAccountMemory,
} from "@/lib/foundingQuest";
import { foundingTesterView } from "@/lib/foundingTester";

function tester(done: number, overrides: Partial<FoundingTester> = {}): FoundingTester {
  const keys = ["added", "placed", "tracked", "received", "rated"] as const;
  const missions = Object.fromEntries(keys.map((k, idx) => [k, idx < done])) as FoundingTester["missions"];
  return {
    eligible: true,
    label: done >= 5 ? "Founding User" : null,
    awardedAt: done >= 5 ? "2026-12-10T08:00:00.000Z" : null,
    missions,
    completedCount: done,
    rewardStatus: done >= 5 ? "issued" : "pending",
    reward: null,
    ...overrides,
  };
}

describe("Xeno's Printshop Builder — stage and layout math", () => {
  it.each([0, 1, 2, 3, 4, 5] as const)("maps %i confirmed steps to street stage%i", (steps) => {
    const view = foundingTesterView({ foundingTester: tester(steps) });
    expect(questStage(view)).toBe(steps);
  });

  it("scales the 390x420 street proportionally with no rounding drift", () => {
    expect(streetMetrics(390)).toEqual({ width: 390, height: 420, scale: 1 });
    expect(streetMetrics(360)).toEqual({ width: 360, height: 388, scale: 360 / 390 });
  });

  it("places walkers w1, w2, w5 on the sidewalk (top 276) and w3, w4 in the park (top 384)", () => {
    const byId = Object.fromEntries(QUEST_WALKERS.map((w) => [w.id, w]));
    expect([byId.w1.top, byId.w2.top, byId.w5.top]).toEqual([276, 276, 276]);
    expect([byId.w3.top, byId.w4.top]).toEqual([384, 384]);
    expect(QUEST_WALKERS.every((w) => w.legMs === 400 && w.width === 18 && w.height === 30 && w.stripWidth === 36)).toBe(
      true,
    );
  });
});

describe("level card badges, buttons and speech bubble lines", () => {
  it("names each level's upgrade as the report does", () => {
    expect(QUEST_LEVELS.map((l) => l.upgrade)).toEqual([
      "Shop opens",
      "Wide-format plotter",
      "Delivery scooter",
      "Rooftop sign",
      "Road to Stage 2",
    ]);
    expect(QUEST_LEVELS.map((l) => l.detail)).toEqual([
      "Pick a service and upload your file.",
      "Counts once GRIDGO confirms your payment.",
      "Follow your print job as the shop works on it.",
      "Pick it up or get it delivered.",
      "Tell us how it went. Final level.",
    ]);
  });

  it("uses the exact level button label for each of the 5 steps while keeping stepAction routes", () => {
    const expectedLabels = [
      "START AN ORDER",
      "OPEN YOUR ORDERS",
      "TRACK MY ORDER",
      "OPEN YOUR ORDERS",
      "TAKE THE SURVEY",
    ];
    expectedLabels.forEach((expected, index) => {
      const view = foundingTesterView({ foundingTester: tester(index) });
      const steps = questSteps(view);
      const current = steps[index];
      const action = questLevelAction(current, {
        cartOpen: false,
        startHref: "/request/category",
        orders: [],
        openSurveyOrderIds: ["ord_survey_1"],
        guideCompleted: true,
      });
      expect(action?.label).toBe(expected);
      expect(levelCardBadge(index + 1, current.status)).toBe(`LEVEL ${index + 1} - NOW`);
    });
  });

  it("returns no button on done or locked levels, or when no survey is open on level 5", () => {
    const view = foundingTesterView({ foundingTester: tester(2) });
    const steps = questSteps(view);
    const ctx = { cartOpen: false, startHref: "/request/category" as const, orders: [], openSurveyOrderIds: [] };
    expect(questLevelAction(steps[0], ctx)).toBeNull();
    expect(questLevelAction(steps[3], ctx)).toBeNull();

    const level5View = foundingTesterView({ foundingTester: tester(4) });
    const level5Steps = questSteps(level5View);
    expect(questLevelAction(level5Steps[4], ctx)).toBeNull();
  });

  it("returns the exact 3 speech bubble lines for levels 1..5 and Quest complete", () => {
    for (let done = 0; done < 5; done++) {
      const view = foundingTesterView({ foundingTester: tester(done) });
      expect(currentQuestLevel(view)).toBe(done + 1);
      expect(bubbleLinesFor(view)).toEqual([
        "I AM XENO!",
        QUEST_LEVELS[done].speechLine,
        "WHAT WILL YOU PRINT TODAY?",
      ]);
    }
    const completeView = foundingTesterView({ foundingTester: tester(5) });
    expect(bubbleLinesFor(completeView)).toEqual(QUEST_COMPLETE_BUBBLE_LINES);
  });
});

describe("tap-to-play lines and 10th-tap combo", () => {
  it("cycles the 8 Xeno tap lines in order and triggers COMBO x10 on every 10th tap", () => {
    for (let tap = 1; tap <= 8; tap++) {
      expect(xenoTapOutcome(tap)).toEqual({ combo: false, badge: null, line: XENO_TAP_LINES[tap - 1] });
    }
    expect(xenoTapOutcome(9)).toEqual({ combo: false, badge: null, line: XENO_TAP_LINES[0] });
    expect(xenoTapOutcome(10)).toEqual({ combo: true, badge: XENO_COMBO_BADGE, line: XENO_COMBO_LINE });
    expect(xenoTapOutcome(20)).toEqual({ combo: true, badge: XENO_COMBO_BADGE, line: XENO_COMBO_LINE });
    expect(DURIAN_TAP_LINE).toBe("DURIAN! SMELLS LIKE DAVAO.");
    expect(MT_APO_TAP_LINE).toBe("MT. APO, HIGHEST IN THE PHILIPPINES!");
  });
});

describe("bonus items (gold trophy & friend at drafting table)", () => {
  const summaryBase: HomeSummary = {
    serverTime: "2026-12-10T08:00:00.000Z",
    tile: "missions",
    missions: null,
    activeOrder: null,
    activeOrderCount: 0,
    testerVoucher: null,
    bugReport: { rewardAvailable: true, amountMinor: 1500 },
  };

  it("shows the bug trophy only when GRIDGO confirms an eligible user's bug reward is no longer available", () => {
    const eligible = { foundingTester: tester(2) };
    expect(hasBugReportBonus(eligible, null)).toBe(false);
    expect(hasBugReportBonus(eligible, summaryBase)).toBe(false);
    expect(
      hasBugReportBonus(eligible, { ...summaryBase, bugReport: { rewardAvailable: false, amountMinor: 1500 } }),
    ).toBe(true);
    // Ineligible account with rewardAvailable: false must NOT get a trophy.
    const ineligible = { foundingTester: tester(0, { eligible: false }) };
    expect(
      hasBugReportBonus(ineligible, { ...summaryBase, bugReport: { rewardAvailable: false, amountMinor: 1500 } }),
    ).toBe(false);
  });

  it.each(["earned", "accepted"])("respects an explicit bug report %s flag over availability", (flag) => {
    const user = { foundingTester: tester(2) };
    for (const earned of [false, true]) {
      const bugReport = { rewardAvailable: earned, amountMinor: 1500, [flag]: earned };
      expect(hasBugReportBonus(user, { ...summaryBase, bugReport })).toBe(earned);
    }
  });

  it("shows the friend at a drafting table only when at least one friend joined", () => {
    const zero: TesterInvites = { code: "ABC", link: "https://example.com", invited: 2, joined: 0, completed: 0 };
    expect(hasFriendJoinedBonus(null)).toBe(false);
    expect(hasFriendJoinedBonus(zero)).toBe(false);
    expect(hasFriendJoinedBonus({ ...zero, joined: 1 })).toBe(true);
    // Invite a friend's sign-up count (gridgo-api#621) earns it on its own.
    expect(hasFriendJoinedBonus(null, 1)).toBe(true);
    expect(hasFriendJoinedBonus(zero, 0)).toBe(false);
    expect(hasFriendJoinedBonus(null, null)).toBe(false);
  });
});

describe("once-only quest moments", () => {
  it("records baseline on first sight without replaying historical progress", () => {
    const { baseline, moment } = evaluateQuestMoments(undefined, {
      doneCount: 3,
      earned: false,
      summaryLoaded: true,
      bugEarned: true,
      invitesLoaded: true,
      friendEarned: true,
    });
    expect(moment).toBeNull();
    expect(baseline).toEqual({
      seenSteps: 3,
      questCompleteSeen: false,
      bugBonusSeen: true,
      friendBonusSeen: true,
    });
  });

  it("plays Level clear once when a new step is confirmed, then Quest complete after step 5", () => {
    let mem: QuestAccountMemory = {
      seenSteps: 0,
      questCompleteSeen: false,
      bugBonusSeen: false,
      friendBonusSeen: false,
    };

    const step1 = evaluateQuestMoments(mem, {
      doneCount: 1,
      earned: false,
      summaryLoaded: true,
      bugEarned: false,
      invitesLoaded: true,
      friendEarned: false,
    });
    expect(step1.moment).toEqual({
      kind: "level_clear",
      fromStage: 0,
      toStage: 1,
      level: 1,
      upgrade: QUEST_LEVELS[0].upgrade,
    });
    mem = acknowledgeQuestMoment(step1.baseline, step1.moment!);
    // Same step count never replays.
    expect(
      evaluateQuestMoments(mem, {
        doneCount: 1,
        earned: false,
        summaryLoaded: true,
        bugEarned: false,
        invitesLoaded: true,
        friendEarned: false,
      }).moment,
    ).toBeNull();

    // Steps 2-5 and the award all land before the next visit: one Level clear
    // per step, in order, then Quest complete.
    for (const level of [2, 3, 4, 5]) {
      const next = evaluateQuestMoments(mem, {
        doneCount: 5,
        earned: true,
        summaryLoaded: true,
        bugEarned: false,
        invitesLoaded: true,
        friendEarned: false,
      });
      expect(next.moment).toMatchObject({ kind: "level_clear", fromStage: level - 1, toStage: level, level });
      mem = acknowledgeQuestMoment(next.baseline, next.moment!);
    }

    const complete = evaluateQuestMoments(mem, {
      doneCount: 5,
      earned: true,
      summaryLoaded: true,
      bugEarned: false,
      invitesLoaded: true,
      friendEarned: false,
    });
    expect(complete.moment).toEqual({ kind: "quest_complete" });
    mem = acknowledgeQuestMoment(complete.baseline, complete.moment!);

    expect(
      evaluateQuestMoments(mem, {
        doneCount: 5,
        earned: true,
        summaryLoaded: true,
        bugEarned: false,
        invitesLoaded: true,
        friendEarned: false,
      }).moment,
    ).toBeNull();
  });

  const snap = (doneCount: number, earned: boolean) => ({
    doneCount,
    earned,
    summaryLoaded: true,
    bugEarned: false,
    invitesLoaded: true,
    friendEarned: false,
  });

  it("plays two Level clears, one per CONTINUE, when two steps are confirmed between visits", () => {
    let mem: QuestAccountMemory = { seenSteps: 1, questCompleteSeen: false, bugBonusSeen: false, friendBonusSeen: false };

    const first = evaluateQuestMoments(mem, snap(3, false));
    expect(first.moment).toEqual({ kind: "level_clear", fromStage: 1, toStage: 2, level: 2, upgrade: QUEST_LEVELS[1].upgrade });
    mem = acknowledgeQuestMoment(first.baseline, first.moment!);

    const second = evaluateQuestMoments(mem, snap(3, false));
    expect(second.moment).toEqual({ kind: "level_clear", fromStage: 2, toStage: 3, level: 3, upgrade: QUEST_LEVELS[2].upgrade });
    mem = acknowledgeQuestMoment(second.baseline, second.moment!);

    expect(evaluateQuestMoments(mem, snap(3, false)).moment).toBeNull();
  });

  it("keeps Quest complete for the award: five steps with the reward paused play nothing, the award plays it", () => {
    // First sight of a client whose reward is paused: all five ticks, no award.
    const first = evaluateQuestMoments(undefined, snap(5, false));
    expect(first.moment).toBeNull();
    expect(first.baseline.questCompleteSeen).toBe(false);

    // Five ticks and still no award: nothing is spent.
    let mem: QuestAccountMemory = { seenSteps: 5, questCompleteSeen: false, bugBonusSeen: false, friendBonusSeen: false };
    expect(evaluateQuestMoments(mem, snap(5, false)).moment).toBeNull();

    // Super Admin resumes the reward and the award lands: Quest complete plays once.
    const awarded = evaluateQuestMoments(mem, snap(5, true));
    expect(awarded.moment).toEqual({ kind: "quest_complete" });
    mem = acknowledgeQuestMoment(awarded.baseline, awarded.moment!);
    expect(evaluateQuestMoments(mem, snap(5, true)).moment).toBeNull();
  });

  it("plays Bug squashed and Friend joined once each when they transition from false to true", () => {
    let mem: QuestAccountMemory = {
      seenSteps: 2,
      questCompleteSeen: false,
      bugBonusSeen: false,
      friendBonusSeen: false,
    };
    const bug = evaluateQuestMoments(mem, {
      doneCount: 2,
      earned: false,
      summaryLoaded: true,
      bugEarned: true,
      invitesLoaded: true,
      friendEarned: true,
    });
    expect(bug.moment).toEqual({ kind: "bug_squashed" });
    mem = acknowledgeQuestMoment(bug.baseline, bug.moment!);

    const friend = evaluateQuestMoments(mem, {
      doneCount: 2,
      earned: false,
      summaryLoaded: true,
      bugEarned: true,
      invitesLoaded: true,
      friendEarned: true,
    });
    expect(friend.moment).toEqual({ kind: "friend_joined" });
    mem = acknowledgeQuestMoment(friend.baseline, friend.moment!);

    expect(
      evaluateQuestMoments(mem, {
        doneCount: 2,
        earned: false,
        summaryLoaded: true,
        bugEarned: true,
        invitesLoaded: true,
        friendEarned: true,
      }).moment,
    ).toBeNull();
  });
});
