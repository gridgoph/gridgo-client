import type { TesterFeedbackTrigger, TesterProgramState } from "@/lib/api";

/**
 * Google Play's closed test (gridgo-api `docs/TESTER_PROGRAM_API.md`).
 *
 * GRIDGO owns the count. The phone no longer shows it — the "Day N of 14"
 * card and its daily reminders were removed — so this module only decides
 * when an enrolled tester sees GRIDGO's feedback ask. Nothing here is drawn
 * for an account that is not enrolled.
 */

/** Where a tester leaves feedback: the store listing, opened as a link. Never in-app review from a tap. */
export const PLAY_FEEDBACK_URL = "https://play.google.com/store/apps/details?id=ph.gridgo.client";

/** The server shows at most one feedback card per 72 hours; the phone holds the same line. */
export const FEEDBACK_COOLDOWN_MS = 72 * 3_600_000;

/**
 * The prefix older builds gave every "Day N of 14" reminder they scheduled.
 * Nothing schedules one any more; it is kept only so launch can cancel what
 * an older build left behind (`cancelLegacyTesterReminders`).
 */
export const TESTER_REMINDER_PREFIX = "gridgo-tester-";

/**
 * Whether the feedback card may be drawn at all. Once today is in, while the
 * program runs; and on a completed run (its day-14 card). Never after
 * production approval, even for a card this phone is still holding.
 * `productionApproved` is the only signal on a completed run (`stopped` is
 * true either way); a GRIDGO without the field reads as not approved.
 */
export function feedbackAllowed(state: TesterProgramState | null): boolean {
  if (!state?.enrolled) return false;
  // Approval ends every ask, a completed run's day-14 card included.
  if (state.productionApproved === true) return false;
  if (state.runComplete) return true;
  return !state.stopped && state.checkedInToday;
}

/** A feedback card this phone has put on screen, per account. */
export type HeldFeedback = {
  userId: string;
  trigger: TesterFeedbackTrigger;
  shownAt: number;
  /** Tapped or dismissed: it does not come back. */
  closed: boolean;
};

/**
 * The feedback card to draw, or null.
 *
 * GRIDGO offers a nudge only when one is due, and stops offering it the moment
 * it is shown, so the phone holds a shown card until it is tapped or dismissed.
 * One card per 72 hours on this phone too: a held card, open or closed, is
 * the only one for that long, whatever the server says.
 */
export function feedbackToShow(
  nudge: { trigger: TesterFeedbackTrigger } | null,
  held: HeldFeedback | null,
  userId: string | null,
  now: number,
): { trigger: TesterFeedbackTrigger; fresh: boolean } | null {
  if (!userId) return null;
  const mine = held && held.userId === userId ? held : null;
  if (mine && now - mine.shownAt < FEEDBACK_COOLDOWN_MS) {
    return mine.closed ? null : { trigger: mine.trigger, fresh: false };
  }
  return nudge ? { trigger: nudge.trigger, fresh: true } : null;
}
