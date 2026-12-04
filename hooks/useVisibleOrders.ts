import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { liveGeneration } from "@/lib/live";
import { useRecentOrderSnapshot } from "@/lib/recentOrders";

/** Only rows already shown during this focus may stay on screen during revalidation. */
export function useVisibleOrders() {
  const snapshot = useRecentOrderSnapshot();
  const [shown, setShown] = useState<typeof snapshot | null>(null);
  useFocusEffect(useCallback(() => {
    if (!snapshot.stale) setShown(snapshot);
  }, [snapshot]));
  useFocusEffect(useCallback(() => () => setShown(null), []));

  const retained = shown?.owner === snapshot.owner && shown.orders === snapshot.orders;
  const orders = snapshot.owner === liveGeneration() && (!snapshot.stale || retained) ? snapshot.orders : null;
  return { orders, updating: orders !== null && snapshot.stale };
}
