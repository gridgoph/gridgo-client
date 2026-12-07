import { useCallback } from "react";
import { useRouter } from "expo-router";

import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import * as api from "@/lib/api";
import { expressCarry, NO_CARRIED_ANSWERS, regularSwitchBlocked } from "@/lib/howSoon";
import { abandonExpressDraft, useExpress } from "@/store/express";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";

/**
 * "Order the regular way" on the Express map: the same product in the regular
 * flow (date, delivery, priorities, GRIDGO's match). It used to open the Docs
 * page, where the only plain document choice was Express again.
 *
 * Review of #564: while any Express attempt is out or its outcome is unknown
 * it is replaced by `blocked` and one action, Open my orders (`openOrders`).
 * Nothing here reads an attempt back: only its own answer clears it. It
 * discards the client's own unplaced
 * draft, carries one file at most and no print choices (`expressCarry`), and
 * replaces Express — and the question, when the question opened this attempt
 * — so back from the date goes where the order began.
 */
export function useOrderRegular(): {
  start: () => void;
  blocked: string | null;
  openOrders: () => void;
} {
  const router = useRouter();
  const blocked = useExpress(regularSwitchBlocked);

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

  return { start, blocked, openOrders };
}
