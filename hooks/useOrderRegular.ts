import { useCallback } from "react";
import { useRouter } from "expo-router";

import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import * as api from "@/lib/api";
import { reconcileExpressAttempts } from "@/lib/expressAttempts";
import { expressCarry, NO_CARRIED_ANSWERS, REGULAR_STILL_CHECKING, REGULAR_WAIT_UNCERTAIN, regularSwitchBlocked } from "@/lib/howSoon";
import { abandonExpressDraft, useExpress } from "@/store/express";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";

/**
 * "Order the regular way" on the Express map: the same product in the regular
 * flow (date, delivery, priorities, GRIDGO's match). It used to open the Docs
 * page, where the only plain document choice was Express again.
 *
 * Review of #564: it waits while any Express attempt is out or its outcome is
 * unknown (`blocked` says why) and offers `checkAgain` to read the unknown
 * ones back (`lib/expressAttempts.ts`); it discards the client's own unplaced
 * draft, carries one file at most and no print choices (`expressCarry`), and
 * replaces Express — and the question, when the question opened this attempt
 * — so back from the date goes where the order began.
 */
export function useOrderRegular(): {
  start: () => void;
  blocked: string | null;
  /** Shown only for attempts whose outcome is unknown; never while one is still out. */
  canCheck: boolean;
  checking: boolean;
  note: string | null;
  checkAgain: () => Promise<void>;
} {
  const router = useRouter();
  const blocked = useExpress(regularSwitchBlocked);
  const checking = useExpress((state) => state.checkingAttempts);
  const note = useExpress((state) => state.attemptsNote);

  const start = useCallback(() => {
    const express = useExpress.getState();
    if (regularSwitchBlocked(express) || express.leaving) return;
    const carry = expressCarry(express, api.productCategoriesNow());
    const fromQuestion = express.openedFrom === "how-soon";
    abandonExpressDraft();
    express.leave();
    beginPrintJob(carry.target);
    useReorderJob.getState().start({
      subcategory: carry.target.subcategory,
      answers: NO_CARRIED_ANSWERS,
      files: carry.file ? [carry.file] : [],
      lineId: null,
      artworkNote: null,
      from: "express",
      carriedLine: carry.line,
    });
    // The question is gone with Express; nothing is left to remember for it.
    useHowSoon.getState().open();
    // A frame for `leave` to lift Express's back guard before the route changes.
    requestAnimationFrame(() => {
      if (fromQuestion) {
        // Express and the question that opened it, then the date in their place.
        router.dismiss(2);
        router.push(whenHref(carry.target));
      } else {
        router.replace(whenHref(carry.target));
      }
    });
  }, [router]);

  const checkAgain = useCallback(async () => {
    const before = useExpress.getState();
    if (before.checkingAttempts || before.leaving) return;
    useExpress.setState({ checkingAttempts: true, attemptsNote: null });
    const result = await reconcileExpressAttempts(before);
    const state = useExpress.getState();
    const checkouts = { ...state.checkouts };
    for (const cartId of result.settledCheckouts) delete checkouts[cartId];
    const askSends = { ...state.askSends };
    for (const key of result.settledAsks) delete askSends[key];
    useExpress.setState({ checkouts, askSends, checkingAttempts: false });
    if (result.placedOrderId) {
      const orderId = result.placedOrderId;
      useExpress.getState().leave();
      requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: orderId } }));
      return;
    }
    if (regularSwitchBlocked(useExpress.getState())) useExpress.setState({ attemptsNote: REGULAR_STILL_CHECKING });
  }, [router]);

  return { start, blocked, canCheck: blocked === REGULAR_WAIT_UNCERTAIN, checking, note, checkAgain };
}
