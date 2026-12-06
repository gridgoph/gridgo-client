/**
 * The jobs waiting on the client right now: one set for Home's notice, its
 * "N more" count, the Orders Needs you filter and that chip's count (review
 * of #555). An Express payment whose minutes ran out is no longer asked for:
 * the pay screen already says so, and GRIDGO sweeps the state a little later.
 */

import type { Order } from "@/lib/api";
import { orderNeedsClient } from "@/lib/orderState";
import { downpaymentDue } from "@/lib/payment";

/** GRIDGO's time, as the pay screen reads it. Unknown: a phone clock never closes a window. */
export type ServerClock = { now: number; known: boolean };

function payBy(order: Order): string | null {
  return order.expressOrder?.payBy ?? order.expressOrder?.payment?.options?.payBy ?? null;
}

/** An Express price held for minutes: a job with a clock on it. */
export function expressPaymentOnTimer(order: Order): boolean {
  return Boolean(payBy(order)) && downpaymentDue(order);
}

export function expressPaymentExpired(order: Order, clock: ServerClock | undefined): boolean {
  const deadline = payBy(order);
  return Boolean(clock?.known && deadline && expressPaymentOnTimer(order) && Date.parse(deadline) <= clock.now);
}

/** Waiting on the client now. Without a clock, the state alone decides. */
export function needsClientNow(order: Order, clock?: ServerClock): boolean {
  return orderNeedsClient(order) && !expressPaymentExpired(order, clock);
}

/**
 * The first Express payment deadline still ahead, on GRIDGO's time: the one
 * moment the set above changes by itself. Null when nothing is counting down.
 */
export function nextActionDeadline(orders: Order[], clock: ServerClock): number | null {
  if (!clock.known) return null;
  let next: number | null = null;
  for (const order of orders) {
    const deadline = payBy(order);
    if (!deadline || !expressPaymentOnTimer(order) || !orderNeedsClient(order)) continue;
    const at = Date.parse(deadline);
    if (Number.isFinite(at) && at > clock.now && (next === null || at < next)) next = at;
  }
  return next;
}
