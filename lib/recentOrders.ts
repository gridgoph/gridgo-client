import * as api from "@/lib/api";
import { liveGeneration, subscribeLive } from "@/lib/live";

// Only for displaying the list and finding incoming calls. Checkout reconciliation
// always asks GRIDGO directly for the result of the payment it just submitted.
let held: { owner: number; orders: api.Order[] } | null = null;
let reading: { owner: number; promise: Promise<api.Order[]> } | null = null;

export function clearRecentOrders(): void {
  held = null;
  reading = null;
}

subscribeLive((resource) => {
  if (resource === "*" || resource === "orders") reading = null;
});

export function recentOrders(): api.Order[] | null {
  return held?.owner === liveGeneration() ? held.orders : null;
}

export function refreshRecentOrders(): Promise<api.Order[]> {
  const owner = liveGeneration();
  if (reading?.owner === owner) return reading.promise;
  const promise = api.listOrders().then((orders) => {
    if (reading?.promise === promise && liveGeneration() === owner) held = { owner, orders };
    return orders;
  }).finally(() => {
    if (reading?.promise === promise) reading = null;
  });
  reading = { owner, promise };
  return promise;
}
