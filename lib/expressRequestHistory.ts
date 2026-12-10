/**
 * What a shop did with this Express request, across every attempt.
 *
 * Each shop GRIDGO asks is its own order, linked by
 * `expressOrder.request.previousOrderId`, and each order's `events` hold only
 * its own shop's answer. GRIDGO refuses a re-pick of any shop already asked on
 * the request (`409 express_shop_already_asked`), so finding out whether that
 * shop said no or ran out of time means reading back through the attempts
 * (production run 1210N). Null when no attempt records it: GRIDGO also marks
 * a shop tried when sending to it failed before any offer was made.
 */

import type { ExpressEvent, Order } from "@/lib/api";

export type ShopRefusal = "declined" | "timed_out";

/** A request is a handful of attempts; this bounds the walk if a link ever loops. */
const MAX_ATTEMPTS = 12;

/** The shops that refused on one attempt, by what they did; the latest event wins. */
export function refusalsBySupplier(events: ExpressEvent[] | null | undefined): Record<string, ShopRefusal> {
  const out: Record<string, ShopRefusal> = {};
  for (const event of events ?? []) {
    if (!event.supplierId) continue;
    if (event.state === "declined") out[event.supplierId] = "declined";
    else if (event.state === "timed_out") out[event.supplierId] = "timed_out";
  }
  return out;
}

/** Reads back from `orderId` through earlier attempts for `supplierId`'s answer; null when unknown or unreadable. */
export async function requestRefusalOf(
  orderId: string,
  supplierId: string,
  read: (id: string) => Promise<Order>,
): Promise<ShopRefusal | null> {
  const seen = new Set<string>();
  let id: string | null = orderId;
  while (id && !seen.has(id) && seen.size < MAX_ATTEMPTS) {
    seen.add(id);
    let order: Order;
    try {
      order = await read(id);
    } catch {
      return null;
    }
    const found = refusalsBySupplier(order.expressOrder?.events)[supplierId];
    if (found) return found;
    id = order.expressOrder?.request?.previousOrderId ?? null;
  }
  return null;
}
