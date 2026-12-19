import { listRequests } from "@/lib/oneRequest";
import { useState } from "react";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { agreedRequestsOn } from "@/lib/oneOrder";
import { liveGeneration } from "@/lib/live";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { openRequests, type PendingRequest } from "@/lib/serviceOrderApi";
import { usePlatformSettings } from "@/store/platformSettings";

export function usePendingRequests() {
  const enabled = usePlatformSettings((s) => agreedRequestsOn(s.settings));
  const one = usePlatformSettings(s => s.settings?.oneOrderFlow?.enabled === true);
  const owner = liveGeneration();
  const [snapshot, setSnapshot] = useState<{ owner: number; rows: PendingRequest[] }>();
  useLiveRefresh(["notifications"], async () => {
    if (!enabled && !one) return;
    const rows: PendingRequest[] = [];
    if (one) {
      const active = await listRequests();
      rows.push(...active.requests.map(r => ({ ...r, oneOrderFlow: true })));
    }
    if (enabled) rows.push(...await openRequests().catch(() => []));
    if (owner === liveGeneration()) setSnapshot({ owner, rows });
  }, { refreshOnFocus: enabled || one });

  const rows = snapshot?.owner === owner ? snapshot.rows.filter(row => row.oneOrderFlow ? one : enabled) : [];
  const mine = rows.filter((row) => row.oneOrderFlow || row.actionBy === "client" && (row.status === "agreed" || row.status === "discussing"));
  const deadlines = mine.flatMap((row) => row.expiresAt ? [row.expiresAt] : []).sort();
  const now = useServerDeadlineNow(deadlines.find((date) => Date.parse(date) > serverNow().getTime()) ?? deadlines[0]);
  return mine.filter((row) => row.oneOrderFlow || !row.expiresAt || !serverClockKnown() || Date.parse(row.expiresAt) > now);
}
