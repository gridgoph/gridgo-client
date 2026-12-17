import { useCallback, useEffect, useRef, useState } from "react";
import { useAppActive } from "@/hooks/useAppActive";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerNow } from "@/hooks/useVoucherClock";
import { userFacingError } from "@/lib/copy";
import { liveGeneration } from "@/lib/live";
import { active, answerAttempt, openPrice, readRequest, remaining, type Answer, type Detail } from "@/lib/oneRequest";
import { serverClockKnown } from "@/lib/serverClock";
import { apiErrorCode } from "@/lib/whoPrints";

export function useOneRequest(id: string, initial?: Detail) {
  const [detail, set] = useState(initial);
  const [failure, report] = useState<{ version: number; status: string; text: string }>();
  const [busy, wait] = useState(false);
  const [offline, lost] = useState(false);
  const [gone, end] = useState(false);
  const [owner] = useState(liveGeneration);
  const lock = useRef(false);
  const seq = useRef(0);
  const reading = useRef<number | null>(null);
  const attempt = useRef<ReturnType<typeof answerAttempt> | null>(null);
  const foreground = useAppActive();
  const deal = detail?.deal;
  const error = failure && failure.version === deal?.version && failure.status === deal.status ? failure.text : "";
  const live = !!deal && active(deal);
  const now = useServerNow(live && foreground ? 1000 : 60000);
  const timer = deal && serverClockKnown() ? remaining(deal, now) : null;
  const elapsed = timer?.elapsed === true;

  const refresh = useCallback(async () => {
    // A connection slower than the poll interval must still be able to answer.
    if (lock.current || reading.current === seq.current || owner !== liveGeneration()) return;
    const ticket = ++seq.current;
    reading.current = ticket;
    try {
      const result = await readRequest(id);
      if (ticket !== seq.current || owner !== liveGeneration() || result.deal.id !== id) return;
      set(prior => prior && prior.deal.version > result.deal.version ? prior : result);
      lost(false);
    } catch (cause) {
      if (ticket !== seq.current || owner !== liveGeneration()) return;
      // Not this client's request, or no longer kept. Asking again won't help.
      if (apiErrorCode(cause) === "request_not_found") end(true);
      else lost(true);
    } finally {
      if (reading.current === ticket) reading.current = null;
    }
  }, [id, owner]);
  useLiveRefresh(["notifications"], refresh, { refreshOnFocus: true, focusDelayMs: 0 });
  const poll = foreground && !gone && (!deal || live);
  useEffect(() => {
    if (!poll) return;
    const resume = setTimeout(refresh, 0);
    const interval = setInterval(refresh, 5000);
    return () => { clearTimeout(resume); clearInterval(interval); };
  }, [poll, elapsed, refresh]);

  async function answer(value: Answer) {
    if (!detail || !deal || !live || elapsed || lock.current || owner !== liveGeneration()) return false;
    if ("offerId" in value) {
      const offer = openPrice(deal);
      if (!offer || offer.id !== value.offerId) return false;
      if (value.action === "counter" && !(value.totalMinor > 0 && value.totalMinor < offer.totalMinor)) return false;
    }
    lock.current = true;
    seq.current++;
    wait(true);
    report(undefined);
    const next = answerAttempt(detail, value);
    if (next.signature !== attempt.current?.signature) attempt.current = next;
    try {
      const result = await attempt.current.run();
      if (owner !== liveGeneration() || result.deal.id !== id) return false;
      set(result);
      lost(false);
      attempt.current = null;
      return true;
    } catch (cause) {
      report({ version: deal.version, status: deal.status, text: userFacingError(cause, "Check the latest reply before trying again.") });
      lock.current = false;
      await refresh();
      return false;
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return { detail, gone, timer, refresh, answer, busy, elapsed,
    error: offline ? "Waiting for an update. Reconnecting…" : error };
}
