import { AppState } from "react-native";
import { useCallback, useLayoutEffect, useRef } from "react";
import { useFocusEffect } from "expo-router";
import {
  changesSent,
  invalidatedSince,
  liveGeneration,
  liveTick,
  subscribeLive,
  type LiveResource,
} from "@/lib/live";

type Finished = { generation: number; tick: number; changes: number; at: number };

/**
 * Focus owns the subscription; callback changes cannot cancel queued work.
 *
 * `freshForMs` lets a screen come back into focus without reading again when
 * its last full refresh is that recent AND nothing could have changed what it
 * shows: no refresh hint for its resources arrived while it was covered, this
 * phone sent GRIDGO nothing but reads since, and the account is the same. A
 * refresh that answers `false` (a read of it failed) never counts as fresh.
 * A live hint always refreshes at once, as before. Zero, the default, reads
 * on every focus.
 */
export function useLiveRefresh(
  resources: readonly LiveResource[],
  refresh: () => void | boolean | Promise<unknown>,
  {
    refreshOnFocus = true,
    focusDelayMs = 80,
    freshForMs = 0,
  }: { refreshOnFocus?: boolean; focusDelayMs?: number; freshForMs?: number } = {},
): void {
  const latest = useRef(refresh);
  const finished = useRef<Finished | null>(null);
  useLayoutEffect(() => {
    latest.current = refresh;
  }, [refresh]);
  const key = resources.join(",");
  const ownerGeneration = liveGeneration();
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let running = false;
      let dirty = false;
      const generation = liveGeneration();
      const flush = async () => {
        timer = null;
        if (
          !active ||
          generation !== liveGeneration() ||
          AppState.currentState === "background" ||
          AppState.currentState === "inactive"
        )
          return;
        if (running) {
          dirty = true;
          return;
        }
        running = true;
        // Hints are counted from the start (one that lands mid-read must not be
        // lost); what this phone sent is counted from the end, because the
        // refresh itself may send reports that are not reads.
        const startTick = liveTick();
        try {
          const answer = await latest.current();
          // A screen that was covered before the answers came may have set
          // them aside, so only a refresh that ended in focus counts.
          finished.current =
            answer === false || !active
              ? null
              : { generation, tick: startTick, changes: changesSent(), at: Date.now() };
        } catch {
          /* Screen owns its error. */
          finished.current = null;
        } finally {
          running = false;
          if (dirty && active) {
            dirty = false;
            timer = setTimeout(() => void flush(), 80);
          }
        }
      };
      const unsubscribe = subscribeLive((resource) => {
        if (resource !== "*" && !key.split(",").includes(resource)) return;
        if (!timer) timer = setTimeout(() => void flush(), 80);
      });
      const last = finished.current;
      const stillFresh =
        freshForMs > 0 &&
        last !== null &&
        last.generation === generation &&
        Date.now() - last.at < freshForMs &&
        last.changes === changesSent() &&
        !invalidatedSince(key ? (key.split(",") as LiveResource[]) : [], last.tick);
      if (refreshOnFocus && !stillFresh) timer = setTimeout(() => void flush(), focusDelayMs);
      return () => {
        active = false;
        unsubscribe();
        if (timer) clearTimeout(timer);
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Account changes must replace the focused subscription even when its resources are unchanged.
    }, [key, ownerGeneration, refreshOnFocus, focusDelayMs, freshForMs]),
  );
}
