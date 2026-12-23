import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { listIssues } from "@/lib/api";
import { openOrderIssue } from "@/lib/issueWindow";

type Status = "checking" | "reported" | "clear" | "unknown";

/**
 * A non-held order can still have a pending issue. Neither its state nor
 * a low survey score tells us whether another report is allowed.
 */
export function useOrderIssueStatus(orderId: string | null) {
  const [check, setCheck] = useState<{ id: string; status: Status } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    if (!orderId) return;
    let active = true;
    setCheck({ id: orderId, status: "checking" });
    void listIssues(orderId).then((issues) => {
      if (active) setCheck({ id: orderId, status: openOrderIssue(issues, orderId) ? "reported" : "clear" });
    }).catch(() => {
      if (active) setCheck({ id: orderId, status: "unknown" });
    });
    return () => { active = false; };
  }, [orderId, attempt]));
  return {
    status: check?.id === orderId ? check.status : "checking",
    retry: () => setAttempt((n) => n + 1),
  };
}
