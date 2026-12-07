import { useCallback } from "react";
import { useRouter } from "expo-router";

import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import * as api from "@/lib/api";
import { reconcileCheckout } from "@/lib/checkoutReconcile";
import { expressCarry, NO_CARRIED_ANSWERS, REGULAR_STILL_CHECKING, regularSwitchBlocked } from "@/lib/howSoon";
import { abandonExpressDraft, useExpress } from "@/store/express";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";

/**
 * "Order the regular way" on the Express map: the same product in the regular
 * flow (date, delivery, priorities, GRIDGO's match). It used to open the Docs
 * page, where the only plain document choice was Express again.
 *
 * Review of #564: while any Express attempt is out or its outcome is unknown
 * it is replaced by `blocked` and Open my orders (`openOrders`); an unknown
 * checkout can also be reconciled by its exact cart (`checkAgain`), never an
 * Ask, which only its own answer settles. It discards the client's own unplaced
 * draft, carries one file at most and no print choices (`expressCarry`), and
 * replaces Express — and the question, when the question opened this attempt
 * — so back from the date goes where the order began.
 */
export function useOrderRegular(): {
  start: () => void;
  blocked: string | null;
  openOrders: () => void;
  /** An unknown checkout to reconcile by its own cart; never while one is still out. */
  canCheck: boolean;
  checking: boolean;
  note: string | null;
  checkAgain: () => Promise<void>;
} {
  const router = useRouter();
  const blocked = useExpress(regularSwitchBlocked);
  const canCheck = useExpress((state) => {
    const attempts = Object.values(state.checkouts);
    return attempts.length > 0 && attempts.every((attempt) => !attempt.open);
  });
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

  // Leaving Express for Orders ends this attempt, as leaving Express does today.
  const openOrders = useCallback(() => router.navigate("/(tabs)/orders"), [router]);

  // Checkout reconciliation of each unknown cart, exactly as Pay does it: nothing is sent again.
  const checkAgain = useCallback(async () => {
    const before = useExpress.getState();
    if (before.checkingAttempts || before.leaving) return;
    useExpress.setState({ checkingAttempts: true, attemptsNote: null });
    for (const [cartId, attempt] of Object.entries(before.checkouts)) {
      if (attempt.open) continue;
      const outcome = await reconcileCheckout(cartId, attempt.at);
      if (!outcome.placed) continue;
      useExpress.getState().settleExpressCheckout(cartId, "settled");
      useExpress.setState({ checkingAttempts: false });
      useExpress.getState().leave();
      requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: outcome.orderId } }));
      return;
    }
    useExpress.setState({ checkingAttempts: false, attemptsNote: REGULAR_STILL_CHECKING });
  }, [router]);

  return { start, blocked, openOrders, canCheck, checking, note, checkAgain };
}
