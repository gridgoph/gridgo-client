import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { effectiveOffsetMs } from "@/lib/serverClock";

/**
 * GRIDGO's time, read again when a deadline passes and when the app comes
 * back to the foreground, without a per-second redraw. A page that stays
 * open across GRIDGO's `payBy` moves on at the deadline, not at its next read,
 * and a deadline that arrives already past is past at once.
 */
export function useServerDeadlineNow(deadline: string | null | undefined, fallbackMs = 0): number {
  const offset = effectiveOffsetMs(fallbackMs);
  const [measurement, setMeasurement] = useState(() => ({ deadline, offset, now: Date.now() + offset }));
  // A slow read can bring a different deadline or a corrected server clock.
  if (measurement.deadline !== deadline || measurement.offset !== offset) {
    setMeasurement({ deadline, offset, now: Date.now() + offset });
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (now: number) => {
      const left = deadline ? Date.parse(deadline) - now : NaN;
      // Re-arm long voucher deadlines before the native timer would overflow.
      if (left > 0) timer = setTimeout(read, Math.min(left + 50, 2_000_000_000));
    };
    const read = () => {
      if (timer) clearTimeout(timer);
      const latest = effectiveOffsetMs(fallbackMs);
      const now = Date.now() + latest;
      setMeasurement({ deadline, offset: latest, now });
      schedule(now);
    };
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") read();
    });
    schedule(Date.now() + offset);
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, [deadline, offset, fallbackMs]);
  return measurement.now;
}
