import { create } from "zustand";

import * as api from "@/lib/api";
import { assertLiveGeneration, liveGeneration, subscribeLive } from "@/lib/live";

// Checkout reconciliation always reads the result of its own payment directly.
type Snapshot = { owner: number; orders: api.Order[] | null };
const useSnapshot = create<Snapshot>(() => ({ owner: liveGeneration(), orders: null }));
const ownOrders = (snapshot: Snapshot) => snapshot.owner === liveGeneration() ? snapshot.orders : null;
export const recentOrders = () => ownOrders(useSnapshot.getState());
export const useRecentOrders = () => useSnapshot(ownOrders);

type ListRead = { owner: number; pending: boolean; promise: Promise<api.Order[] | null> };
let latest: ListRead | null = null;

export function clearRecentOrders(): void {
  latest = null;
  useSnapshot.setState({ owner: liveGeneration(), orders: null });
}

subscribeLive((resource) => {
  if (resource === "*" || resource === "orders") clearRecentOrders();
});

/** A focused screen schedules its own follow-up if invalidation retires this read. */
export function refreshRecentOrders(): Promise<api.Order[] | null> {
  const owner = liveGeneration();
  if (latest?.owner === owner && latest.pending) return latest.promise;
  const replacement = () => {
    assertLiveGeneration(owner);
    return latest?.owner === owner ? latest.promise : null;
  };
  const promise: Promise<api.Order[] | null> = api.listOrders().then((orders) => {
    if (latest?.promise !== promise || owner !== liveGeneration()) return replacement();
    useSnapshot.setState({ owner, orders });
    return orders;
  }, (error) => {
    if (latest?.promise !== promise || owner !== liveGeneration()) return replacement();
    useSnapshot.setState({ owner, orders: null });
    throw error;
  }).finally(() => {
    if (latest?.promise === promise) latest.pending = false;
  });
  latest = { owner, pending: true, promise };
  return promise;
}

/** The incoming-call sweep needs a current list even when no screen schedules a follow-up. */
export async function readCurrentOrders(): Promise<api.Order[]> {
  const owner = liveGeneration();
  let orders = await refreshRecentOrders();
  while (orders === null) {
    assertLiveGeneration(owner);
    orders = await refreshRecentOrders();
  }
  assertLiveGeneration(owner);
  return orders;
}
