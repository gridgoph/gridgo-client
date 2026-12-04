import { create } from "zustand";

import * as api from "@/lib/api";
import { assertLiveGeneration, liveGeneration, subscribeLive } from "@/lib/live";

// Checkout reconciliation always reads the result of its own payment directly.
type Snapshot = { owner: number; orders: api.Order[] | null };
const useSnapshot = create<Snapshot>(() => ({ owner: liveGeneration(), orders: null }));
const ownOrders = (snapshot: Snapshot) => snapshot.owner === liveGeneration() ? snapshot.orders : null;
export const recentOrders = () => ownOrders(useSnapshot.getState());
export const useRecentOrders = () => useSnapshot(ownOrders);

type ListRead = { owner: number; pending: boolean; promise: Promise<api.Order[]> };
let latest: ListRead | null = null;

export function clearRecentOrders(): void {
  latest = null;
  useSnapshot.setState({ owner: liveGeneration(), orders: null });
}

subscribeLive((resource) => {
  if (resource === "*" || resource === "orders") clearRecentOrders();
});

export function refreshRecentOrders(): Promise<api.Order[]> {
  const owner = liveGeneration();
  if (latest?.owner === owner && latest.pending) return latest.promise;
  const replacement = () => {
    assertLiveGeneration(owner);
    if (latest?.owner === owner) return latest.promise;
    // On reconnect the call sweep may be the only consumer left to start a fresh read.
    return refreshRecentOrders();
  };
  const promise: Promise<api.Order[]> = api.listOrders().then((orders) => {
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
