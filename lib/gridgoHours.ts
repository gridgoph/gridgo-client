/**
 * GRIDGO's own opening hours (`settings.operatingHours.schedule`) read at one
 * moment: open, and until when, or closed, and when it next opens. Support
 * answers and riders deliver only inside these hours, so the same reading
 * says both. Only the schedule GRIDGO sent is read: without one, nothing is
 * said, never invented hours.
 */
import type { HubSchedule } from "@/lib/api";
import { clockLabel } from "@/lib/hubPickup";

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export type GridgoHoursNow =
  | { open: true; closesMinute: number }
  /** `when` is "" for later today, " tomorrow", or " Mon". */
  | { open: false; opensMinute: number; when: string };

function localDay(epochMs: number, offsetMinutes: number): { weekday: number; minute: number; iso: string } {
  const local = new Date(epochMs + offsetMinutes * 60_000);
  return {
    weekday: local.getUTCDay(),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
    iso: local.toISOString().slice(0, 10),
  };
}

function closedOn(schedule: HubSchedule, iso: string): boolean {
  return (schedule.closures ?? []).some((closure) => closure.startDay <= iso && iso <= closure.endDay);
}

/** Open now and until when, or closed and when it next opens; null without hours. */
export function gridgoHoursNow(schedule: HubSchedule | null | undefined, now: number = Date.now()): GridgoHoursNow | null {
  const week = schedule?.week ?? [];
  if (!schedule || !week.length) return null;
  const offset = schedule.utcOffsetMinutes ?? 480;
  const today = localDay(now, offset);
  if (!closedOn(schedule, today.iso)) {
    const open = week.find(
      (window) => window.weekday === today.weekday && window.opensMinute <= today.minute && today.minute < window.closesMinute,
    );
    if (open) return { open: true, closesMinute: open.closesMinute };
  }
  for (let ahead = 0; ahead < 14; ahead += 1) {
    const day = localDay(now + ahead * 86_400_000, offset);
    if (closedOn(schedule, day.iso)) continue;
    const next = week
      .filter((window) => window.weekday === day.weekday && (ahead > 0 || window.opensMinute > today.minute))
      .sort((left, right) => left.opensMinute - right.opensMinute)[0];
    if (!next) continue;
    const when = ahead === 0 ? "" : ahead === 1 ? " tomorrow" : ` ${DAY_SHORT[day.weekday]}`;
    return { open: false, opensMinute: next.opensMinute, when };
  }
  return null;
}

/**
 * "8:00 AM tomorrow" while GRIDGO is closed and so no rider delivers (finding
 * C12); null while it is open, or when GRIDGO sent no hours.
 */
export function deliveryOpensWords(schedule: HubSchedule | null | undefined, now: number = Date.now()): string | null {
  const hours = gridgoHoursNow(schedule, now);
  return hours && !hours.open ? `${clockLabel(hours.opensMinute)}${hours.when}` : null;
}
