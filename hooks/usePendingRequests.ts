import { useState } from "react";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { liveGeneration } from "@/lib/live";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { openRequests, type PendingRequest } from "@/lib/serviceOrderApi";
import { usePlatformSettings } from "@/store/platformSettings";

export function usePendingRequests() {
  const enabled = usePlatformSettings((s) => s.settings?.newOrderFlow?.enabled === true);
  const owner = liveGeneration();
  const [snapshot, setSnapshot] = useState<{ owner: number; rows: PendingRequest[] }>();
  useLiveRefresh(["notifications"], async () => {
    if (!enabled) return;
    const rows = await openRequests().catch(() => []);
    if (owner === liveGeneration()) setSnapshot({ owner, rows });
  }, { refreshOnFocus: enabled });

  const rows = enabled && snapshot?.owner === owner ? snapshot.rows : [];
  const mine = rows.filter((row) => row.actionBy === "client" && (row.status === "agreed" || row.status === "discussing"));
  const deadlines = mine.flatMap((row) => row.expiresAt ? [row.expiresAt] : []).sort();
  const now = useServerDeadlineNow(deadlines.find((date) => Date.parse(date) > serverNow().getTime()) ?? deadlines[0]);
  return mine.filter((row) => !row.expiresAt || !serverClockKnown() || Date.parse(row.expiresAt) > now);
}
