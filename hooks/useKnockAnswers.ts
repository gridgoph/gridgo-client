import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

import { KNOCK_ANSWER_NOTIFICATION_TYPE } from "@/lib/knock";
import { subscribeLive } from "@/lib/live";
import { expressFlow, useExpress } from "@/store/express";
import { knockRecords, useExpressKnock } from "@/store/expressKnock";
import { useNotifications } from "@/store/notifications";

/**
 * How a knock's answer reaches the map (gridgo-api#583, piece C1). There is
 * no polling: a waiting knock is read once
 * - when the notifications stream says something changed (the shop's answer
 *   writes the client an `express_knock_answer` notice),
 * - when a push lands in the foreground (it refreshes the inbox, and a new
 *   answer notice appears there), and
 * - when the map comes back into focus (or the app to the front).
 * Its "Waiting 2 of 15 min" runs on the phone clock in between.
 *
 * `cardSupplierId` / `cardKnockId` are the open card's own waiting knock as the map read it (S7),
 * for a knock this phone did not send in this flow.
 *
 * "<shop> can take it" opens the existing accept-first waiting screen for the
 * order GRIDGO made, once, like a sent request does.
 */
export function useKnockAnswers({
  focused,
  cardSupplierId,
  cardKnockId,
}: {
  focused: boolean;
  cardSupplierId: string | null;
  cardKnockId: string | null;
}): void {
  const router = useRouter();
  const cardKnock = cardSupplierId && cardKnockId ? { supplierId: cardSupplierId, knockId: cardKnockId } : null;
  const card = useRef(cardKnock);
  useEffect(() => {
    card.current = cardSupplierId && cardKnockId ? { supplierId: cardSupplierId, knockId: cardKnockId } : null;
  }, [cardSupplierId, cardKnockId]);

  const reread = useCallback(async () => {
    const state = useExpressKnock.getState();
    const waiting = Object.entries(knockRecords(state))
      .filter(([, record]) => record.knock?.status === "waiting")
      .map(([supplierId]) => supplierId);
    const extra = card.current;
    const reads = waiting.map((supplierId) => state.read(supplierId));
    if (extra && !waiting.includes(extra.supplierId)) reads.push(state.read(extra.supplierId, extra.knockId));
    await Promise.all(reads);
  }, []);

  // A waiting knock first seen on the card (a cold start, an answer lost to a
  // timeout) is read once, so the box says "Waiting N of 15 min" (review F4).
  useEffect(() => {
    if (!cardSupplierId || !cardKnockId) return;
    if (useExpressKnock.getState().records[cardSupplierId]?.knock?.id === cardKnockId) return;
    void useExpressKnock.getState().read(cardSupplierId, cardKnockId);
  }, [cardSupplierId, cardKnockId]);

  const hasWaiting = useExpressKnock((state) => Object.values(knockRecords(state)).some((record) => record.knock?.status === "waiting"));
  const listening = hasWaiting || cardKnock != null;
  // The stream's hint, and coming back into focus. The map's own `focused`
  // (screen focus and the app in front) gates both, so a covered map reads nothing.
  // The card's state is fresh when the knock is sent or the map is read; only
  // coming back to the map (a covering screen, the app behind) reads it again.
  const wasFocused = useRef(focused);
  useEffect(() => {
    const regained = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (regained && listening) void reread();
  }, [focused, listening, reread]);
  useEffect(() => {
    if (!listening || !focused) return;
    return subscribeLive((resource) => {
      if (resource === "*" || resource === "notifications" || resource === "orders") void reread();
    });
  }, [listening, focused, reread]);

  // A foreground push refreshes the inbox; a new answer notice there is the answer.
  useEffect(() => {
    if (!listening) return;
    return useNotifications.subscribe((state, previous) => {
      if (state.items === previous.items) return;
      const before = new Set(previous.items.map((item) => item.id));
      if (state.items.some((item) => item.type === KNOCK_ANSWER_NOTIFICATION_TYPE && !before.has(item.id))) void reread();
    });
  }, [listening, reread]);

  // "Can take it": into the accept-first waiting screen, once.
  const accepted = useExpressKnock((state) => {
    // "Open your request" on a yes only the card carries.
    if (state.requested && !state.opened[state.requested]) return state.requested;
    for (const record of Object.values(knockRecords(state))) {
      const orderId = record.knock?.status === "accepted" ? (record.knock.orderId ?? null) : null;
      if (orderId && !state.opened[orderId]) return orderId;
    }
    return null;
  });
  useEffect(() => {
    if (!accepted || !focused) return;
    const express = useExpress.getState();
    if (express.leaving || express.step !== "printer") return;
    const flow = expressFlow();
    useExpressKnock.getState().markOpened(accepted);
    express.leave();
    requestAnimationFrame(() => {
      if (expressFlow() === flow) router.replace({ pathname: "/express/order/[id]", params: { id: accepted } });
    });
  }, [accepted, focused, router]);
}
