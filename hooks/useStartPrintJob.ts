import { oneOrderOn } from "@/lib/oneOrder";
import { useCallback } from "react";
import { useRouter } from "expo-router";

import * as api from "@/lib/api";
import { asksHowSoon, howSoonHref, type PrintTarget } from "@/lib/howSoon";
import { clearMatchSelections } from "@/lib/matchSelection";
import { nextAddresses, nextDeadline, nextSettings } from "@/lib/requestStepPrefetch";
import { useHowSoon } from "@/store/howSoon";
import { usePlatformSettings } from "@/store/platformSettings";
import { useJobDeadline } from "@/store/jobDeadline";
import { useJobFulfilment } from "@/store/jobFulfilment";
import { jobRankingNow, useOrderRanking } from "@/store/orderRanking";
import { useReorderJob } from "@/store/reorderJob";

/**
 * A new job on this product: the last job's date, delivery, ranking, reorder
 * and picks are dropped, and the date step's reads start. A new job is asked
 * its own ranking again, and no pick from an earlier match may ride along.
 * The deadline comes before the match, because it decides which shops are
 * offered at all rather than how they are ranked.
 */
export function beginPrintJob({ category, subcategory }: PrintTarget): void {
  useJobDeadline.getState().clear();
  useJobFulfilment.getState().clear();
  useOrderRanking.getState().clear();
  useReorderJob.getState().clear();
  clearMatchSelections();
  nextDeadline.start(subcategory, () => api.deadlineDays(subcategory));
  nextAddresses.start("", () => api.listAddresses());
  nextSettings.start("", () => usePlatformSettings.getState().load({ refresh: true }));
  void api.recordFunnel({ kind: "product_viewed", productCode: subcategory });
}

/** The regular flow's first step for a product. */
export function whenHref({ category, subcategory }: PrintTarget) {
  return { pathname: "/request/when" as const, params: { subcategory, category } };
}

/**
 * Leaving the "what am I printing?" screens for the match.
 *
 * Every job goes the same way: the date (`app/request/when.tsx`), then
 * delivery or pick-up with the address (`app/request/fulfilment.tsx`), then
 * confirming or re-ranking what it matches on (`app/request/rank.tsx`), then
 * the match. A basket started before the fulfilment step keeps its old way:
 * no fulfilment question, the drop-off asked first only when distance leads,
 * and the address at checkout (`lib/requestFulfilment.ts`).
 *
 * Document printing asks "How soon do you need it?" first
 * (`lib/howSoon.ts`): Express or this flow. The question's own "Plan it for
 * later" calls `beginPrintJob` itself.
 *
 * Both category screens and Home route through this, so a job cannot start
 * with the last job's date, ranking or picks on one of them and not the other,
 * and every product picked is counted once as a funnel view.
 */
export function useStartPrintJob() {
  const router = useRouter();

  return useCallback(
    (categoryCode: string, subcategoryCode: string) => {
      if (oneOrderOn(usePlatformSettings.getState().settings)) {
        router.push({ pathname: "/services", params: { category: categoryCode } });
        return;
      }
      if (asksHowSoon(categoryCode, subcategoryCode)) {
        useHowSoon.getState().open();
        router.push(howSoonHref());
        return;
      }
      const target = { category: categoryCode, subcategory: subcategoryCode };
      beginPrintJob(target);
      router.push(whenHref(target));
    },
    [router],
  );
}

/**
 * Whether the drop-off has to come first.
 *
 * Read from the order this job matches on — its own re-rank, else the usual
 * order. Exported so the screens either side of the ranking step apply the
 * same rule the API does when it refuses a match for want of a pin. A job that
 * chose delivery or pick-up already has its point, so it is never asked.
 */
export function needsDropoffFirst(dropoff: unknown): boolean {
  if (useJobFulfilment.getState().choice) return false;
  return jobRankingNow()?.[0] === "distance" && !dropoff;
}
