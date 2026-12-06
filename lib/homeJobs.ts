/**
 * How Home sorts a client's jobs into the three questions it answers.
 *
 * Needs you: the job is waiting on the client, so it leads, and every one of
 * them is shown — hiding a job that is waiting on someone is how it stays
 * waiting. In progress: GRIDGO, a shop or a rider has it, and the client wants
 * to know where it has got to. Finished: nothing more will happen, so it is a
 * quiet line the client can reopen, never a card competing with live work.
 *
 * Waiting and in-progress jobs keep the API's own order. Finished jobs are
 * the latest ones — whatever finished last, the way Orders sorts by default —
 * because a client looking back wants the job that just came in, not the
 * first one they ever placed.
 */

import type { Order } from "@/lib/api";
import { sortOrders } from "@/lib/orderList";
import { isTrackingState, orderNeedsClient } from "@/lib/orderState";
import { downpaymentDue } from "@/lib/payment";

/** Cards and rows Home draws per group. Orders is one tap away for the rest. */
export const HOME_IN_PROGRESS_LIMIT = 3;
export const HOME_FINISHED_LIMIT = 2;

/**
 * States after which nothing more happens to the job from the client's side.
 * `delivered` counts: the issue window it opens is its own state
 * (`issue_window_open`), which asks for the client and so is never here.
 * `cancelled` counts too: nothing more will be printed, and Orders already
 * files it under Done.
 */
const FINISHED_STATES = new Set(["delivered", "completed", "payout_released", "cancelled"]);

export function isFinishedOrderState(state: string): boolean {
  return FINISHED_STATES.has(state);
}

export type HomeJobs = {
  needsYou: Order[];
  inProgress: Order[];
  /** Every job in progress, including the ones past the limit. */
  inProgressTotal: number;
  finished: Order[];
  /** A delivery a rider is bringing now, wherever it sits in the list. */
  liveDelivery: Order | null;
};

export function homeJobs(orders: Order[]): HomeJobs {
  const needsYou: Order[] = [];
  const active: Order[] = [];
  const done: Order[] = [];

  for (const order of orders) {
    if (orderNeedsClient(order)) needsYou.push(order);
    else if (isFinishedOrderState(order.state)) done.push(order);
    // A state this app does not know is treated as live: calling an unknown
    // job finished would tell the client to stop watching it.
    else active.push(order);
  }

  return {
    needsYou,
    inProgress: active.slice(0, HOME_IN_PROGRESS_LIMIT),
    inProgressTotal: active.length,
    finished: sortOrders(done, "recent").slice(0, HOME_FINISHED_LIMIT),
    // From every live job: a delivery on its way may also be waiting on the client (a balance due).
    liveDelivery: orders.find((order) => order.fulfillmentMode === "delivery" && isTrackingState(order.state) && !isFinishedOrderState(order.state)) ?? null,
  };
}

/** GRIDGO's time, as the pay screen reads it. Unknown: a phone clock never closes a window. */
export type HomeClock = { now: number; known: boolean };

function payBy(order: Order): string | null {
  return order.expressOrder?.payBy ?? order.expressOrder?.payment?.options?.payBy ?? null;
}

/** An Express price held for minutes: the one job on Home with a clock on it. */
function expressPaymentOnTimer(order: Order): boolean {
  return Boolean(payBy(order)) && downpaymentDue(order);
}

/**
 * An Express payment whose time ran out: the pay screen already says so, and
 * GRIDGO sweeps the state a little later, so Home must not still ask for it.
 */
function expressPaymentExpired(order: Order, clock: HomeClock | undefined): boolean {
  const deadline = payBy(order);
  return Boolean(clock?.known && deadline && expressPaymentOnTimer(order) && Date.parse(deadline) <= clock.now);
}

function stillNeedsYou(jobs: HomeJobs, clock: HomeClock | undefined): Order[] {
  return jobs.needsYou.filter((order) => !expressPaymentExpired(order, clock));
}

/** Jobs still waiting on the client besides the one a card already shows. */
export function moreNeedingYou(jobs: HomeJobs, clock: HomeClock | undefined, shownId: string | null): number {
  return stillNeedsYou(jobs, clock).filter((order) => order.id !== shownId).length;
}

export type HomeNotice = {
  order: Order;
  /** Jobs still waiting on the client besides the one shown. */
  more: number;
};

/**
 * The one job Home's notice slot shows (prodqa 1206): an Express payment
 * running out first, then a delivery on its way, then the first job waiting
 * on the client. An older job waiting on the client must not hold the slot
 * while something happening now has minutes on it; a payment whose minutes
 * ran out holds nothing (review of #555).
 */
export function homeNotice(jobs: HomeJobs, clock?: HomeClock): HomeNotice | null {
  const waiting = stillNeedsYou(jobs, clock);
  const lead = waiting.find(expressPaymentOnTimer) ?? jobs.liveDelivery ?? waiting[0] ?? null;
  if (!lead) return null;
  return { order: lead, more: moreNeedingYou(jobs, clock, lead.id) };
}
