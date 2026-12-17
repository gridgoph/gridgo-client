import { useEffect, useState } from "react";

import { useScreenFocused } from "@/hooks/useScreenFocused";
import { liveGeneration } from "@/lib/live";
import { useOrderResume, type OrderPlace } from "@/store/orderResume";
import { useSession } from "@/store/session";

/**
 * Keeps this client's place in an order while its screen is open. Leaving the
 * order drops it, so back from a sent request never leads into it again. A
 * session that ended under the screen keeps it for the same client. Pass
 * undefined while the place is not known yet.
 */
export function useKeepPlace(place: OrderPlace | null | undefined): void {
  const [screen] = useState(() => ({}));
  const [owner] = useState(liveGeneration);
  const focused = useScreenFocused();
  const userId = useSession((s) => s.user?.id);
  const record = place === undefined ? undefined : JSON.stringify(place);
  useEffect(() => {
    if (focused && userId && record !== undefined && owner === liveGeneration())
      useOrderResume.getState().remember(screen, userId, JSON.parse(record));
  }, [focused, userId, owner, screen, record]);
  useEffect(() => () => useOrderResume.getState().leave(screen, owner !== liveGeneration()), [screen, owner]);
}
