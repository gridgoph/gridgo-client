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
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/**
 * How far ahead the next opening is looked for. gridgo-api accepts a closure
 * of up to 90 days (`operating-hours.js`), plus a week to reach an open day.
 */
const LOOK_AHEAD_DAYS = 98;

export type GridgoHoursNow =
  | { open: true; closesMinute: number }
  /**
   * `opens` is null when no opening was found in the look-ahead. `when` is ""
   * for later today, " tomorrow", " Mon" within the week, else " Mon, Dec 28".
   */
  | { open: false; opens: { minute: number; when: string } | null };

function localDay(epochMs: number, offsetMinutes: number): { weekday: number; minute: number; iso: string; month: number; date: number } {
  const local = new Date(epochMs + offsetMinutes * 60_000);
  return {
    weekday: local.getUTCDay(),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
    iso: local.toISOString().slice(0, 10),
    month: local.getUTCMonth(),
    date: local.getUTCDate(),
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
  for (let ahead = 0; ahead < LOOK_AHEAD_DAYS; ahead += 1) {
    const day = localDay(now + ahead * 86_400_000, offset);
    if (closedOn(schedule, day.iso)) continue;
    const next = week
      .filter((window) => window.weekday === day.weekday && (ahead > 0 || window.opensMinute > today.minute))
      .sort((left, right) => left.opensMinute - right.opensMinute)[0];
    if (!next) continue;
    const when =
      ahead === 0
        ? ""
        : ahead === 1
          ? " tomorrow"
          : ahead < 7
            ? ` ${DAY_SHORT[day.weekday]}`
            : ` ${DAY_SHORT[day.weekday]}, ${MONTH_SHORT[day.month]} ${day.date}`;
    return { open: false, opens: { minute: next.opensMinute, when } };
  }
  return { open: false, opens: null };
}

/**
 * Delivery is not running now: riders deliver only in GRIDGO's hours.
 * `opens` is when it next opens ("8:00 AM tomorrow"), or null when that is not
 * known. Null overall while GRIDGO is open, or when it sent no hours.
 *
 * `known: false` is the other case (`DELIVERY_HOURS_UNKNOWN`): GRIDGO's hours
 * did not load, so whether delivery runs is not known either, and a shop
 * greyed `closed_now` may be open. Nothing then says Closed or No delivery.
 */
export type DeliveryPause = { opens: string | null; known: boolean };

/** Deliver with GRIDGO's hours not loaded (settings read failed or not arrived). */
export const DELIVERY_HOURS_UNKNOWN: DeliveryPause = { opens: null, known: false };

export function deliveryPause(schedule: HubSchedule | null | undefined, now: number = Date.now()): DeliveryPause | null {
  const hours = gridgoHoursNow(schedule, now);
  if (!hours || hours.open) return null;
  return { opens: hours.opens ? `${clockLabel(hours.opens.minute)}${hours.opens.when}` : null, known: true };
}
