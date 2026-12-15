/**
 * Xeno's Printshop Builder — Founding User 8-bit quest screen (client#571).
 *
 * Pure logic and exact layout constants from issue #571 (source report
 * 8042EA98). Zero React/RN imports so every stage, line, tap-to-play combo,
 * bonus gate and once-only pop-up rule is unit-tested directly.
 */

import type { QuestStageKey, QuestWalkerKey } from "@/constants/images";
import type { HomeSummary, TesterInvites, User } from "@/lib/api";
import {
  FOUNDING_TESTER_STEPS,
  readFoundingTester,
  stepAction,
  type FoundingTesterView,
  type MissionKey,
  type StepAction,
  type StepContext,
  type StepRow,
  type StepStatus,
} from "@/lib/foundingTester";

/* --------------------------------------------------------------------------
   Street layout geometry (390 x 420 px design space, scaled with width)
   -------------------------------------------------------------------------- */

export const STREET_WIDTH = 390;
export const STREET_HEIGHT = 420;
export const STREET_HUD_STAGE = "STAGE 1";

export const XENO_BOX = {
  left: 246,
  top: 231,
  width: 48,
  height: 60,
  stripWidth: 96,
  frameMs: 1000,
} as const;

/** The bubble's 206 x 44 inside, drawn with a 3 px outline around it (212 x 50 outside). */
export const BUBBLE_BOX = {
  left: 176,
  top: 154,
  width: 206,
  height: 44,
  line: 3,
  cycleMs: 3000,
  tapDurationMs: 2000,
} as const;

export const JEEPNEY_BOX = {
  top: 300,
  width: 141,
  height: 63,
  durationMs: 9000,
} as const;

export const TRICYCLE_BOX = {
  top: 312,
  width: 66,
  height: 42,
  durationMs: 7000,
} as const;

export const TROPHY_BOX = {
  left: 24,
  top: 375,
  width: 24,
  height: 36,
} as const;

export const FRIEND_BOX = {
  left: 288,
  top: 381,
  width: 63,
  height: 33,
} as const;

/** Tap-to-play street hotspots in 390x420 coordinates. */
export const DURIAN_HOTSPOT = { left: 28, top: 232, width: 68, height: 60 } as const;
export const MT_APO_HOTSPOT = { left: 112, top: 48, width: 166, height: 76 } as const;

export type WalkerSpec = {
  id: QuestWalkerKey;
  lane: "sidewalk" | "park";
  top: number;
  width: number;
  height: number;
  stripWidth: number;
  legMs: number;
  direction: "right" | "left";
  durationMs: number;
  /** Starting progress (0..1) so walkers are spread cleanly across the street at rest. */
  initialProgress: number;
};

/**
 * Five pedestrians: w1, w2, w5 on the sidewalk at top 276; w3, w4 in the park
 * at top 384. Two-frame 36x30 strips (18x30 per frame) flipping every 0.4 s.
 */
export const QUEST_WALKERS: readonly WalkerSpec[] = [
  { id: "w1", lane: "sidewalk", top: 276, width: 18, height: 30, stripWidth: 36, legMs: 400, direction: "right", durationMs: 12000, initialProgress: 0.08 },
  { id: "w2", lane: "sidewalk", top: 276, width: 18, height: 30, stripWidth: 36, legMs: 400, direction: "left", durationMs: 14000, initialProgress: 0.72 },
  { id: "w5", lane: "sidewalk", top: 276, width: 18, height: 30, stripWidth: 36, legMs: 400, direction: "right", durationMs: 16000, initialProgress: 0.44 },
  { id: "w3", lane: "park", top: 384, width: 18, height: 30, stripWidth: 36, legMs: 400, direction: "right", durationMs: 13000, initialProgress: 0.24 },
  { id: "w4", lane: "park", top: 384, width: 18, height: 30, stripWidth: 36, legMs: 400, direction: "left", durationMs: 15000, initialProgress: 0.62 },
] as const;

/** Exact street height for any screen width (keeps 390:420 proportions, no layout shift). */
export function streetMetrics(containerWidth: number): { width: number; height: number; scale: number } {
  const width = Math.max(1, Math.floor(containerWidth));
  const scale = width / STREET_WIDTH;
  return { width, height: Math.round(STREET_HEIGHT * scale), scale };
}

/* --------------------------------------------------------------------------
   The five quest levels
   -------------------------------------------------------------------------- */

export type QuestLevelSpec = {
  level: 1 | 2 | 3 | 4 | 5;
  key: MissionKey;
  title: string;
  /** What counts, in the report's words for the level card. */
  detail: string;
  /** The upgrade's name (`Shop opens`), also the Level clear `NEW:` tag. */
  upgrade: string;
  /** What the upgrade does to the street. */
  upgradeLine: string;
  buttonLabel: string;
  speechLine: string;
};

/**
 * The five levels as the report writes them. Titles are the steps' own; the
 * detail and upgrade lines are this screen's copy and never change what counts
 * (`lib/foundingTester.ts` and GRIDGO decide that).
 */
export const QUEST_LEVELS: readonly QuestLevelSpec[] = [
  {
    level: 1,
    key: "added",
    title: FOUNDING_TESTER_STEPS[0].title,
    detail: "Pick a service and upload your file.",
    upgrade: "Shop opens",
    upgradeLine: "Xeno opens the GRIDGO print shop doors.",
    buttonLabel: "START AN ORDER",
    speechLine: "LET'S OPEN OUR SHOP!",
  },
  {
    level: 2,
    key: "placed",
    title: FOUNDING_TESTER_STEPS[1].title,
    detail: "Counts once GRIDGO confirms your payment.",
    upgrade: "Wide-format plotter",
    upgradeLine: "A drone drops it into the shop window.",
    buttonLabel: "OPEN YOUR ORDERS",
    speechLine: "PLACE YOUR ORDER. I'LL PRINT IT!",
  },
  {
    level: 3,
    key: "tracked",
    title: FOUNDING_TESTER_STEPS[2].title,
    detail: "Follow your print job as the shop works on it.",
    upgrade: "Delivery scooter",
    upgradeLine: "A GRIDGO scooter parks outside and customers line up.",
    buttonLabel: "TRACK MY ORDER",
    speechLine: "TRACK YOUR ORDER WITH ME!",
  },
  {
    level: 4,
    key: "received",
    title: FOUNDING_TESTER_STEPS[3].title,
    detail: "Pick it up or get it delivered.",
    upgrade: "Rooftop sign",
    upgradeLine: "A second floor and a big GRIDGO sign pop up.",
    buttonLabel: "OPEN YOUR ORDERS",
    speechLine: "YOUR PRINTS ARE ALMOST HERE!",
  },
  {
    level: 5,
    key: "rated",
    title: FOUNDING_TESTER_STEPS[4].title,
    detail: "Tell us how it went. Final level.",
    upgrade: "Road to Stage 2",
    upgradeLine: "A golden Stage 2 gate opens and Xeno gets a crown.",
    buttonLabel: "TAKE THE SURVEY",
    speechLine: "ONE SURVEY TO GO!",
  },
] as const;

export function levelSpec(level: number): QuestLevelSpec {
  const index = Math.min(QUEST_LEVELS.length - 1, Math.max(0, Math.floor(level) - 1));
  return QUEST_LEVELS[index];
}

export function levelSpecForKey(key: MissionKey): QuestLevelSpec {
  return QUEST_LEVELS.find((entry) => entry.key === key) ?? QUEST_LEVELS[0];
}

/** Which street picture (stage0..stage5) matches GRIDGO's confirmed step count. */
export function questStage(view: FoundingTesterView | null): QuestStageKey {
  if (!view) return 0;
  if (view.kind === "earned") return 5;
  const clamped = Math.min(5, Math.max(0, Math.floor(view.doneCount)));
  return clamped as QuestStageKey;
}

/** Normalized 5-step list for the quest screen (earned marks all five done). */
export function questSteps(view: FoundingTesterView | null): StepRow[] {
  if (view?.kind === "missions") return view.steps;
  if (view?.kind === "earned") {
    return FOUNDING_TESTER_STEPS.map((step) => ({ ...step, status: "done" as const }));
  }
  return [];
}

/** Which 1-based level the card opens on: the current next step, or 5 once complete. */
export function currentQuestLevel(view: FoundingTesterView | null): number {
  if (!view) return 1;
  if (view.kind === "earned") return 5;
  const nextIndex = view.steps.findIndex((step) => step.status === "next");
  if (nextIndex >= 0) return nextIndex + 1;
  return Math.max(1, view.steps.length);
}

/** Level card eyebrow (`LEVEL n - NOW`, `LEVEL n - DONE`, `LEVEL n - LOCKED`). */
export function levelCardBadge(level: number, status: StepStatus): string {
  if (status === "next") return `LEVEL ${level} - NOW`;
  if (status === "done") return `LEVEL ${level} - DONE`;
  return `LEVEL ${level} - LOCKED`;
}

/**
 * The quest button for a level card. Only the current (`next`) step carries an
 * active button; its navigation target still comes strictly from `stepAction`,
 * while its label matches the quest spec (`START AN ORDER`, `OPEN YOUR ORDERS`,
 * `TRACK MY ORDER`, `TAKE THE SURVEY`).
 */
export function questLevelAction(step: StepRow, context: StepContext): StepAction | null {
  if (step.status !== "next") return null;
  const action = stepAction(step.key, context);
  if (!action) return null;
  return { label: levelSpecForKey(step.key).buttonLabel, href: action.href };
}

/* --------------------------------------------------------------------------
   Speech bubble & tap-to-play (fun only, never saved, earns nothing)
   -------------------------------------------------------------------------- */

export const XENO_TAP_LINES = [
  "HELLO! I AM XENO!",
  "HEHE, THAT TICKLES!",
  "WHAT WILL YOU PRINT TODAY?",
  "BEEP BOOP. PAPER READY!",
  "MAAYONG ADLAW, DAVAO!",
  "I CAN PRINT ANYTHING!",
  "DO NOT FOLD ME!",
  "ONE MORE TAP...",
] as const;

export const XENO_COMBO_LINE = "COMBO! YOU ARE MY BEST FRIEND!";
export const XENO_COMBO_BADGE = "COMBO x10";
export const DURIAN_TAP_LINE = "DURIAN! SMELLS LIKE DAVAO.";
export const MT_APO_TAP_LINE = "MT. APO, HIGHEST IN THE PHILIPPINES!";

export const QUEST_COMPLETE_BUBBLE_LINES = [
  "I AM XENO!",
  "YOU DID IT!",
  "WELCOME, FOUNDING USER!",
] as const;

/** The three rotating speech-bubble lines (3 s each). */
export function bubbleLinesFor(view: FoundingTesterView | null): readonly [string, string, string] {
  const stage = questStage(view);
  if (view?.kind === "earned" || stage >= 5) return QUEST_COMPLETE_BUBBLE_LINES;
  const current = levelSpec(currentQuestLevel(view));
  return ["I AM XENO!", current.speechLine, "WHAT WILL YOU PRINT TODAY?"];
}

export type XenoTapOutcome = {
  combo: boolean;
  badge: string | null;
  line: string;
};

/** Result of the Nth tap on Xeno (1-based). Every 10th tap triggers the dance + combo. */
export function xenoTapOutcome(tapCount: number): XenoTapOutcome {
  const count = Math.max(1, Math.floor(tapCount));
  if (count % 10 === 0) {
    return { combo: true, badge: XENO_COMBO_BADGE, line: XENO_COMBO_LINE };
  }
  // Cycle through the 8 lines in order on non-combo taps.
  const nonComboIndex = count - Math.floor(count / 10) - 1;
  return {
    combo: false,
    badge: null,
    line: XENO_TAP_LINES[nonComboIndex % XENO_TAP_LINES.length],
  };
}

/* --------------------------------------------------------------------------
   Park bonus items (server-driven only, never guessed)
   -------------------------------------------------------------------------- */

/**
 * Gold trophy in the park: earned once Operations/Super Admin confirms one of
 * the client's bug reports.
 *
 * `gridgo-api`'s `GET /me/home-summary` returns
 * `bugReport: { rewardAvailable: foundingTesterEligible && !bugReportRewardFor }`.
 * For an eligible Founding User, `rewardAvailable === false` on a loaded
 * summary means a confirmed `bug_report` reward exists. Unknown (null summary)
 * is always false.
 */
export function hasBugReportBonus(
  user: Pick<User, "foundingTester"> | null | undefined,
  summary: HomeSummary | null | undefined,
): boolean {
  const bug = summary?.bugReport as (HomeSummary["bugReport"] & { earned?: boolean; accepted?: boolean }) | undefined;
  if (!bug) return false;
  // An explicit answer, including false, takes precedence over the legacy signal.
  if (typeof bug.earned === "boolean") return bug.earned;
  if (typeof bug.accepted === "boolean") return bug.accepted;
  const tester = readFoundingTester(user);
  const eligible = tester?.eligible === true || Boolean(tester?.awardedAt);
  return eligible && bug.rewardAvailable === false;
}

/**
 * Friend at drafting table in the park: earned once at least one friend has
 * signed up with the person's link. Invite a friend's `counts.downloaded`
 * (gridgo-api#621, while its switch is on) counts a sign-up with the code; the
 * Founding Tester invite's `joined` counts a form response matched to an account.
 */
export function hasFriendJoinedBonus(
  invites: TesterInvites | null | undefined,
  friendsDownloaded: number | null = null,
): boolean {
  if (typeof friendsDownloaded === "number" && friendsDownloaded > 0) return true;
  if (!invites) return false;
  return (typeof invites.joined === "number" && invites.joined > 0) || (typeof invites.completed === "number" && invites.completed > 0);
}

/* --------------------------------------------------------------------------
   Once-only moments (Level clear, Quest complete, Bug squashed, Friend joined)
   -------------------------------------------------------------------------- */

export type QuestAccountMemory = {
  /** Highest confirmed step count observed on this phone (0..5). */
  seenSteps?: number;
  /** Whether Quest complete has already played (or was already earned on first sight). */
  questCompleteSeen?: boolean;
  /** Whether the bug-report bonus was already seen (false = observed unearned, true = popped/history). */
  bugBonusSeen?: boolean;
  /** Whether the friend-joined bonus was already seen (false = observed unearned, true = popped/history). */
  friendBonusSeen?: boolean;
};

export type QuestSnapshot = {
  doneCount: number;
  earned: boolean;
  summaryLoaded: boolean;
  bugEarned: boolean;
  invitesLoaded: boolean;
  friendEarned: boolean;
};

export type QuestMoment =
  | { kind: "level_clear"; fromStage: QuestStageKey; toStage: QuestStageKey; level: number; upgrade: string }
  | { kind: "quest_complete" }
  | { kind: "bug_squashed" }
  | { kind: "friend_joined" };

/**
 * Computes the next once-only pop-up to display on the Founding User screen
 * and the updated baseline memory.
 *
 * First sight of an account establishes a baseline without popping historical
 * progress (matching the `seenOpen` rule on `FoundingTesterCelebration`). Once
 * a baseline exists, every newly confirmed step plays Level clear once, step 5
 * / award plays Quest complete once, and each newly earned park bonus plays its
 * pop-up once.
 */
export function evaluateQuestMoments(
  previous: QuestAccountMemory | undefined,
  snapshot: QuestSnapshot,
): { baseline: QuestAccountMemory; moment: QuestMoment | null } {
  const doneCount = Math.min(5, Math.max(0, Math.floor(snapshot.doneCount)));
  const baseline: QuestAccountMemory = { ...(previous ?? {}) };

  // First time this phone has seen the account's steps: record as history.
  if (baseline.seenSteps === undefined) {
    baseline.seenSteps = doneCount;
    // Keyed on the award, never on five ticks: a paused reward has all five
    // steps and no award yet, and Quest complete must wait for it.
    baseline.questCompleteSeen = snapshot.earned;
  }

  // First time summary / invites load: record initial bonus state without popping history.
  if (snapshot.summaryLoaded && baseline.bugBonusSeen === undefined) {
    baseline.bugBonusSeen = snapshot.bugEarned;
  }
  if (snapshot.invitesLoaded && baseline.friendBonusSeen === undefined) {
    baseline.friendBonusSeen = snapshot.friendEarned;
  }

  // 1. Newly confirmed step -> Level clear, one level at a time: two steps
  // confirmed between visits play two Level clears, one per CONTINUE.
  if (doneCount > baseline.seenSteps) {
    const fromStage = Math.min(4, Math.max(0, baseline.seenSteps)) as QuestStageKey;
    const toStage = (fromStage + 1) as QuestStageKey;
    const spec = levelSpec(toStage);
    return {
      baseline,
      moment: {
        kind: "level_clear",
        fromStage,
        toStage,
        level: spec.level,
        upgrade: spec.upgrade,
      },
    };
  }

  // 2. The award has landed and Quest complete hasn't played yet.
  if (snapshot.earned && baseline.questCompleteSeen === false) {
    return { baseline, moment: { kind: "quest_complete" } };
  }

  // 3. Accepted bug report bonus just transitioned false -> true.
  if (snapshot.summaryLoaded && snapshot.bugEarned && baseline.bugBonusSeen === false) {
    return { baseline, moment: { kind: "bug_squashed" } };
  }

  // 4. Friend signed up bonus just transitioned false -> true.
  if (snapshot.invitesLoaded && snapshot.friendEarned && baseline.friendBonusSeen === false) {
    return { baseline, moment: { kind: "friend_joined" } };
  }

  return { baseline, moment: null };
}

/** Records a played moment into persisted account memory so it never replays. */
export function acknowledgeQuestMoment(memory: QuestAccountMemory | undefined, moment: QuestMoment): QuestAccountMemory {
  const next: QuestAccountMemory = { ...(memory ?? {}) };
  switch (moment.kind) {
    case "level_clear":
      next.seenSteps = Math.max(next.seenSteps ?? 0, moment.toStage);
      return next;
    case "quest_complete":
      next.seenSteps = 5;
      next.questCompleteSeen = true;
      return next;
    case "bug_squashed":
      next.bugBonusSeen = true;
      return next;
    case "friend_joined":
      next.friendBonusSeen = true;
      return next;
  }
}
