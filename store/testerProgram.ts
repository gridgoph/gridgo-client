import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import * as api from "@/lib/api";
import { createPersistStorage } from "@/lib/persistStorage";
import { PLAY_FEEDBACK_URL, TESTER_REMINDER_PREFIX, type HeldFeedback } from "@/lib/testerProgram";
import { getNotificationsNative } from "@/store/push";

const STORAGE_KEY = "gridgo.client.testerProgram.v1";

type TesterProgramStore = {
  /** The account the answer below belongs to. */
  owner: string | null;
  /** GRIDGO's last answer, or null before one (and after a failed read). */
  program: api.TesterProgramState | null;
  /** When `program` was read: the clock the feedback cooldown is judged by. */
  readAt: number;
  /** The feedback card on screen, per account. Persisted, so a closed card stays closed. */
  held: HeldFeedback | null;
  /** Read the program; an open on a day not yet in checks it in, silently. */
  load: (userId: string | null) => Promise<void>;
  feedbackShown: (trigger: api.TesterFeedbackTrigger, now?: number) => void;
  feedbackTapped: () => Promise<void>;
  feedbackDismissed: () => void;
  /** Another account, or a sign-out: forget the answer. */
  reset: () => void;
};

let sequence = 0;

/** GRIDGO's check-in answer for an account that is no longer a tester (`404 not_enrolled`). */
function notEnrolled(error: unknown): boolean {
  return error instanceof api.ApiError && error.status === 404;
}

/** What the check-in records as this build: `1.0.552`, or the platform for a dev build. */
export function testerAppVersion(): string {
  const version = Constants.expoConfig?.version?.trim();
  return version ? `${version} (${Platform.OS})` : Platform.OS;
}

/**
 * The Google Play tester program for the signed-in client — what is left of it
 * on this phone: GRIDGO's feedback ask (`TesterFeedbackCard`).
 *
 * The "Day N of 14" card and its daily reminders are gone. Opening the app
 * still counts as the day's check-in, quietly, because GRIDGO's feedback ask
 * follows the run and Operations still reads it; nothing on screen counts days.
 * Every read is silent on failure: an account that is not a tester — or a
 * GRIDGO without the routes — sees nothing at all.
 */
export const useTesterProgram = create<TesterProgramStore>()(
  persist(
    (set, get) => ({
      owner: null,
      program: null,
      readAt: 0,
      held: null,
      load: async (userId) => {
        if (!userId) {
          get().reset();
          return;
        }
        const mine = ++sequence;
        if (get().owner !== userId) set({ owner: userId, program: null });
        let program: api.TesterProgramState;
        try {
          program = await api.getTesterProgram();
        } catch {
          return;
        }
        if (mine !== sequence) return;
        set({ program, readAt: Date.now() });
        if (!program.enrolled || program.checkedInToday || program.stopped) return;
        try {
          program = await api.testerCheckIn(testerAppVersion(), "open");
        } catch (error) {
          // No longer enrolled: the run is over, whatever the read said.
          // Anything else: today simply is not in; nothing is shown either way.
          if (!notEnrolled(error)) return;
          program = { enrolled: false };
        }
        if (mine !== sequence) return;
        set({ program, readAt: Date.now() });
      },
      feedbackShown: (trigger, now = Date.now()) => {
        const owner = get().owner;
        if (!owner) return;
        set({ held: { userId: owner, trigger, shownAt: now, closed: false } });
        void api.reportTesterFeedback("shown", trigger).catch(() => undefined);
      },
      feedbackTapped: async () => {
        const held = get().held;
        if (!held) return;
        set({ held: { ...held, closed: true } });
        void api.reportTesterFeedback("tapped", held.trigger).catch(() => undefined);
        try {
          await Linking.openURL(PLAY_FEEDBACK_URL);
        } catch {
          // Nothing to open it with; the card has done what it can.
        }
      },
      feedbackDismissed: () => {
        const held = get().held;
        if (!held) return;
        set({ held: { ...held, closed: true } });
        void api.reportTesterFeedback("dismissed", held.trigger).catch(() => undefined);
      },
      reset: () => {
        sequence++;
        set({ owner: null, program: null });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createPersistStorage(),
      partialize: (state) => ({ held: state.held }),
    },
  ),
);

/**
 * Take back every "Day N of 14" reminder an older build left on this phone.
 *
 * Builds before this one scheduled up to thirty evenings of local reminders
 * ahead (`gridgo-tester-…`). Those live in the OS, not in the app, so they
 * would keep firing after the update unless something cancels them; this runs
 * once per launch. Delivered ones still sitting in the tray go too, so a tap
 * cannot land on a card that no longer exists. Never asks for permission, and
 * a phone with nothing scheduled (web, Expo Go, a new install) does nothing.
 */
export async function cancelLegacyTesterReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  const Notifications = getNotificationsNative();
  if (!Notifications) return;
  const ours = (identifier: string) => identifier.startsWith(TESTER_REMINDER_PREFIX);
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((entry) => ours(entry.identifier))
        .map((entry) => Notifications.cancelScheduledNotificationAsync(entry.identifier)),
    );
  } catch {
    // Nothing scheduled, or no scheduler: nothing to take back.
  }
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(
      presented
        .filter((entry) => ours(entry.request.identifier))
        .map((entry) => Notifications.dismissNotificationAsync(entry.request.identifier)),
    );
  } catch {
    // The tray could not be read; a stale reminder there opens the inbox.
  }
}
