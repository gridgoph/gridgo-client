import { useCallback } from "react";
import { useRouter } from "expo-router";

import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import * as api from "@/lib/api";
import { allPlans, carriedFromExpressLine, expressCarry } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";

/**
 * "Order the regular way" on the Express map: the same product in the regular
 * flow (date, delivery, priorities, GRIDGO's match), started at once in place
 * of the Express screen. It used to open the Docs page, where the only plain
 * document choice was Express again.
 *
 * The files ride along through the Reorder carry, so nothing is uploaded
 * twice: the Artwork step attaches the ones the matched product takes and
 * says which it does not, and the date step says what else is asked again.
 */
export function useOrderRegular() {
  const router = useRouter();

  return useCallback(() => {
    const express = useExpress.getState();
    const carry = expressCarry(express.prints, express.files, api.productCategoriesNow());
    const plans = allPlans(express.prints);
    express.leave();
    beginPrintJob(carry.target);
    useReorderJob.getState().start({
      subcategory: carry.target.subcategory,
      answers: carry.answers,
      files: carry.files,
      lineId: null,
      artworkNote: null,
      from: "express",
      carriedLine: carriedFromExpressLine(carry.files.length, plans),
    });
    // Back on the question, if it is under Express, the answer now drawn is this one.
    useHowSoon.getState().choose("regular");
    // A frame for `leave` to lift Express's back guard before the route changes.
    requestAnimationFrame(() => router.replace(whenHref(carry.target)));
  }, [router]);
}
