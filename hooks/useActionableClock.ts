import { useEffect, useMemo, useState } from "react";

import { useServerNow } from "@/hooks/useVoucherClock";
import { nextActionDeadline, type ServerClock } from "@/lib/actionable";
import type { Order } from "@/lib/api";
import { serverClockKnown, serverNow } from "@/lib/serverClock";

/** The slow tick an idle screen keeps; the deadline wake does the precise work. */
const IDLE_TICK_MS = 60_000;

/**
 * GRIDGO's time for judging which jobs wait on the client (`needsClientNow`).
 * It ticks once a minute, and wakes once more exactly when the first Express
 * payment deadline passes, sampling GRIDGO's time as it fires, so a payment
 * whose window closed stops being asked for that moment (review of #555).
 */
export function useActionableClock(orders: Order[] | null): ServerClock {
  const ticked = useServerNow(IDLE_TICK_MS);
  const [wokeAt, setWokeAt] = useState(0);
  const now = Math.max(ticked, wokeAt);
  const known = serverClockKnown();
  const next = orders ? nextActionDeadline(orders, { now, known }) : null;

  useEffect(() => {
    if (next === null) return;
    const timer = setTimeout(() => setWokeAt(serverNow().getTime()), Math.max(0, next - now) + 1);
    return () => clearTimeout(timer);
  }, [next, now]);

  return useMemo(() => ({ now, known }), [now, known]);
}
