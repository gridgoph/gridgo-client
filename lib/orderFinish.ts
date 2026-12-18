import type { Order } from "@/lib/api";
import { trackerOf } from "@/lib/orderTracker";

/**
 * When an order stopped being work, in the client's words.
 *
 * GRIDGO's terminal order states are `completed`, `payout_released` and
 * `cancelled` (gridgo-api `TRANSITIONS`). Delivery itself ends earlier, at
 * `delivered` and the check window (`issue_window_open`) after it. There is no
 * `refunded` state: a settled refund leaves the order `cancelled` or
 * `completed` with a `refundDisposition`.
 *
 * GRIDGO stores no `completedAt`. The time is the one its own tracker serves
 * the client (`src/order-tracker.js`): the Express pickup, the opening of the
 * check window, or the first delivered-or-later timeline entry. The tracker's
 * last step carries it; an older payload without a tracker is read the same
 * way from the order.
 */

const DONE_STATES = new Set(["delivered", "issue_window_open", "completed", "payout_released"]);

/** Past every ready time: delivered, collected, completed, paid out or cancelled. */
export function isPastReady(order: Pick<Order, "state"> | null | undefined): boolean {
  return Boolean(order && (DONE_STATES.has(order.state) || order.state === "cancelled"));
}

type FinishShape = Pick<Order, "state"> &
  Partial<Pick<Order, "timeline" | "issueWindowOpenedAt" | "fulfillmentMode" | "tracker">> & {
    expressOrder?: unknown;
    cancelledAt?: string | null;
  };

export type OrderFinish = {
  kind: "delivered" | "collected" | "finished" | "cancelled";
  at: string | null;
  /** "Delivered Fri, Dec 18 · 2:36 PM", or the word alone without a time. */
  label: string;
};

const time = (value: unknown): string | null =>
  typeof value === "string" && value.trim() && !Number.isNaN(new Date(value).getTime()) ? value : null;

function firstTimeline(order: FinishShape, states: Set<string>): string | null {
  for (const row of Array.isArray(order.timeline) ? order.timeline : []) {
    if (row && states.has(row.state)) {
      const at = time(row.at);
      if (at) return at;
    }
  }
  return null;
}

/** "Fri, Dec 18 · 2:36 PM" in Davao time, where the order was printed and handed over. */
export function finishedAtLabel(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric" });
  const clock = date.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
  return `${day} · ${clock}`;
}

export const FINISH_WORD: Record<OrderFinish["kind"], string> = {
  delivered: "Delivered",
  collected: "Collected",
  finished: "Finished",
  cancelled: "Cancelled",
};

function finish(kind: OrderFinish["kind"], at: string | null): OrderFinish {
  return { kind, at, label: at ? `${FINISH_WORD[kind]} ${finishedAtLabel(at)}` : FINISH_WORD[kind] };
}

/** The finished line, or null while the order is still on its way. */
export function orderFinish(order: FinishShape | null | undefined): OrderFinish | null {
  if (!order) return null;
  if (order.state === "cancelled") {
    return finish("cancelled", time(order.cancelledAt) ?? firstTimeline(order, new Set(["cancelled"])));
  }
  if (!DONE_STATES.has(order.state)) return null;
  const last = trackerOf(order)?.steps.at(-1);
  const trackerAt = last && (last.key === "delivered" || last.key === "picked_up") ? time(last.at) : null;
  const express = order.expressOrder && typeof order.expressOrder === "object" ? (order.expressOrder as { pickedUpAt?: unknown }) : null;
  const at = trackerAt ?? time(express?.pickedUpAt) ?? time(order.issueWindowOpenedAt) ?? firstTimeline(order, DONE_STATES);
  const kind: OrderFinish["kind"] =
    last?.key === "delivered" || (!last && order.fulfillmentMode === "delivery")
      ? "delivered"
      : last?.key === "picked_up" || order.fulfillmentMode === "pickup"
        ? "collected"
        : "finished";
  return finish(kind, at);
}
