import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { SpecRow } from "@/components/SpecRow";
import { CompletedMark } from "@/components/icons/OrderMarks";
import type { Issue, Order } from "@/lib/api";
import * as api from "@/lib/api";
import { summarizeJobComplete } from "@/lib/jobComplete";
import type { PaidComplaint } from "@/lib/refunds";

type Props = {
  order: Order;
  paidComplaint: PaidComplaint | null;
  /**
   * The sentence without the fact rows, for the order screen's received view
   * (report 5A28D524): the body already says how it arrived, that nothing was
   * wrong and that it is paid, and the rows' detail is under View details.
   */
  compact?: boolean;
};

/**
 * The job, finished.
 *
 * A job under v2 closes itself when the issue window expires, so nothing on
 * the screen used to mark the moment: the chip flipped to "Completed" and the
 * line under the title said "This job is closed." This card is the sentence a
 * person would say instead — it arrived, nothing was wrong with it, it is
 * paid, you are done — followed by the three facts that back the sentence up.
 *
 * It reads the issue list itself so that "nothing reported" is a fact rather
 * than a guess. Until that read answers, and if it fails, the copy says the
 * window closed and stops there; see `lib/jobComplete.ts`.
 *
 * No control. The rating prompt below it is the finished job's one action,
 * and this card is the record it sits under.
 */
export function JobCompleteCard({ order, paidComplaint, compact = false }: Props) {
  const [issues, setIssues] = useState<Issue[] | null>(null);

  useEffect(() => {
    let live = true;
    api
      .listIssues(order.id)
      .then((list) => {
        if (live) setIssues(list);
      })
      .catch(() => {
        if (live) setIssues(null);
      });
    return () => {
      live = false;
    };
  }, [order.id]);

  const summary = summarizeJobComplete(order, issues, paidComplaint);

  return (
    <View
      className="gg-card gap-4"
      accessibilityRole="summary"
      accessibilityLabel={`${summary.headline}. ${summary.body}`}
    >
      <View className="flex-row items-center gap-4">
        <CompletedMark size={44} />
        <View className="flex-1 gap-1">
          <Text className="text-h3 text-text-primary">{summary.headline}</Text>
          <Text className="text-body text-text-secondary">{summary.body}</Text>
        </View>
      </View>
      {compact ? null : (
        <View>
          {summary.facts.map((fact) => (
            <SpecRow key={fact.label} label={fact.label} value={fact.value} />
          ))}
        </View>
      )}
    </View>
  );
}
