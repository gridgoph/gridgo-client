import { useEffect, useMemo, useState } from "react";

import { useServerNow } from "@/hooks/useVoucherClock";
import { nextActionDeadline, type ServerClock } from "@/lib/actionable";
import type { Order } from "@/lib/api";
import { serverClockKnown, serverNow } from "@/lib/serverClock";

/** The slow tick an idle screen keeps; the deadline wake does the precise work. */
const IDLE_TICK_MS = 60_000;

/** GRIDGO's time this moment, read lazily by React (state initializer and updater). */
const readServerClock = () => serverNow().getTime();

/**
 * What about the orders can move a deadline. A content key rather than the
 * array, because a caller may hand over a fresh empty list on every render.
 */
const deadlineKey = (orders: Order[] | null) =>
  orders?.map((order) => `${order.id}:${order.state}:${order.updatedAt}:${order.expressOrder?.payBy ?? ""}`).join("|") ?? "";

/**
 * GRIDGO's time for judging which jobs wait on the client (`needsClientNow`).
 * It ticks once a minute, reads the time afresh whenever the orders change, and
 * wakes once more exactly when the first Express payment deadline passes, so a
 * payment whose window closed stops being asked for that moment — including
 * one that arrived between ticks, or arrived already expired (review of #555).
 */
export function useActionableClock(orders: Order[] | null): ServerClock {
  const ticked = useServerNow(IDLE_TICK_MS);
  const [wokeAt, setWokeAt] = useState(0);
  // New rows are judged on the time they arrive, never on the last minute tick.
  const key = deadlineKey(orders);
  const [seenKey, setSeenKey] = useState(key);
  const [sampledAt, setSampledAt] = useState(readServerClock);
  if (seenKey !== key) {
    setSeenKey(key);
    setSampledAt(readServerClock);
  }
  const now = Math.max(ticked, wokeAt, sampledAt);
  const known = serverClockKnown();
  const next = orders ? nextActionDeadline(orders, { now, known }) : null;

  useEffect(() => {
    if (next === null) return;
    let timer: ReturnType<typeof setTimeout>;
    // The delay counts from the moment the wake is armed, not from any earlier sample. A later
    // API Date header can move GRIDGO's time backwards meanwhile; a wake that lands before the
    // deadline arms again for what is left rather than waiting for the slow tick.
    const arm = () => {
      timer = setTimeout(() => {
        const at = readServerClock();
        if (at <= next) arm();
        else setWokeAt(at);
      }, Math.max(0, next - readServerClock()) + 1);
    };
    arm();
    return () => clearTimeout(timer);
  }, [next]);

  return useMemo(() => ({ now, known }), [now, known]);
}
