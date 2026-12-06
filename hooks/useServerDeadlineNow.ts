import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { serverNow } from "@/lib/serverClock";

/**
 * GRIDGO's time, read again when a deadline passes and when the app comes
 * back to the foreground, without a per-second redraw. A page that stays
 * open across GRIDGO's `payBy` moves on at the deadline, not at its next read,
 * and a deadline that arrives already past is past at once.
 */
export function useServerDeadlineNow(deadline: string | null | undefined): number {
  const [now, setNow] = useState(() => serverNow().getTime());
  // A deadline that arrives or changes, even one already past (a slow read that lands after it),
  // is measured against GRIDGO's time now, not the time this page mounted (review of #557).
  const [measured, setMeasured] = useState(deadline ?? null);
  if (measured !== (deadline ?? null)) {
    setMeasured(deadline ?? null);
    setNow(serverNow().getTime());
  }
  useEffect(() => {
    const read = () => setNow(serverNow().getTime());
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") read();
    });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const left = deadline ? Date.parse(deadline) - serverNow().getTime() : NaN;
    // setTimeout overflows past about 24.8 days; such a deadline is read again on the next foreground.
    if (Number.isFinite(left) && left > 0 && left < 2_000_000_000) timer = setTimeout(read, left + 50);
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, [deadline]);
  return now;
}
