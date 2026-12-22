import { useEffect, useReducer } from "react";
import { AppState } from "react-native";

import { effectiveOffsetMs } from "@/lib/serverClock";

const FINAL_WINDOW = 15 * 60_000;

// Native timers can count less elapsed time than the wall clock after sleep.
// Leave distant vouchers alone, then check more often near the boundary.
function nextCheck(left: number): number {
  if (left > FINAL_WINDOW) return Math.min(left - FINAL_WINDOW, 2_000_000_000);
  return Math.min(left + 50, left <= 60_000 ? 5_000 : 30_000);
}

/** Read the current server clock on each render. An idle screen redraws at the
 * deadline, on a clock correction or on resume, never on each timer tick. */
export function useServerDeadlineNow(deadline: string | null | undefined, fallbackMs = 0): number {
  const [, refresh] = useReducer((tick: number) => tick + 1, 0);
  const until = deadline ? Date.parse(deadline) : NaN;
  const offset = effectiveOffsetMs(fallbackMs);
  const now = Date.now() + offset;
  const reached = now >= until;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = (resumed = false) => {
      clearTimeout(timer);
      const latest = effectiveOffsetMs(fallbackMs);
      const left = until - (Date.now() + latest);
      if (resumed || latest !== offset || (left <= 0) !== reached) refresh();
      if (left > 0) timer = setTimeout(check, nextCheck(left));
    };
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") check(true);
    });
    check();
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, [until, reached, offset, fallbackMs]);
  return now;
}
