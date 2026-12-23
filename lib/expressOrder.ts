/**
 * What an Express order says after Place order (gridgo-client#443; gridgo-api
 * `docs/EXPRESS_API.md#states-shop-actions-and-five-minute-timer`). The
 * server's `expressOrder.status` decides; this only turns it into one hero,
 * a four-stop rail and the one thing the client can do.
 */

import type { ExpressEvent, ExpressOrder, Order } from "@/lib/api";
import { serverClockKnown } from "@/lib/serverClock";
import { mayHavePaid, RECEIPT_KEPT, receiptKept } from "@/lib/expressResend";

export type ExpressPhase =
  | "checking"
  | "sending"
  | "moved"
  | "accepted"
  | "printing"
  | "ready"
  | "on_the_way"
  | "done"
  | "cancelled"
  /** A3: the shop accepted and the five-minute payment window is open. */
  | "pay_now"
  /** A3: the window closed with nothing sent; GRIDGO is cancelling for a re-pick. */
  | "pay_expired"
  /** A3: the shop declined, timed out or the window closed. The client picks again. */
  | "repick";

export type ExpressView = {
  phase: ExpressPhase;
  title: string;
  line: string;
  /** 0 Placed, 1 Printing, 2 Ready, 3 Picked up / Delivered. Null when cancelled. */
  railIndex: number | null;
  /** Free cancellation holds until a shop accepts. */
  cancellable: boolean;
};

export const RAIL_LABELS = (pickup: boolean) => ["Placed", "Printing", "Ready", pickup ? "Picked up" : "Delivered"];

/** The newest event that is not the plain "sending" restart. */
function lastTurn(events: ExpressEvent[]): ExpressEvent | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index].state !== "sending") return events[index];
  }
  return null;
}

/** A3 is paid after the shop accepts (gridgo-api B26328C8). */
export function paysAfterAcceptance(express: Pick<ExpressOrder, "paymentTiming"> | null | undefined): boolean {
  return express?.paymentTiming === "after_acceptance";
}

/** Whether the A3 payment is still the client's to send: not yet sent, or sent back. */
function paymentOwed(order: Partial<Pick<Order, "state" | "payments">>): boolean {
  if (order.state !== "awaiting_initial_payment") return false;
  const record = order.payments?.initial ?? order.payments?.downpayment;
  return !record || ["not_submitted", "rejected"].includes(record.status);
}

export function expressView(
  order: Pick<Order, "fulfillmentMode" | "expressOrder"> & Partial<Pick<Order, "state" | "payments">>,
  shopName: string | null,
  now: number = Date.now(),
  clockKnown: boolean = serverClockKnown(),
): ExpressView {
  const express = order.expressOrder as ExpressOrder;
  const pickup = order.fulfillmentMode !== "delivery";
  const shop = shopName ?? "the shop";
  const turn = lastTurn(express.events ?? []);
  const after = paysAfterAcceptance(express);
  if (express.repickRequired) {
    return {
      phase: "repick",
      title: "Pick another printer",
      line: `${capitalise(shop)} could not take it this time. Your files are kept, and nothing was paid for it.`,
      railIndex: null,
      cancellable: false,
    };
  }
  if (after && express.status === "accepted" && express.payBy && paymentOwed(order)) {
    // Only GRIDGO's own time may close the window (review of #519); unknown, Pay stays until GRIDGO cancels.
    const open = !clockKnown || Date.parse(express.payBy) > now;
    return open
      ? {
          phase: "pay_now",
          title: `${capitalise(shop)} accepted`,
          line: "Pay now to keep this price and start printing.",
          railIndex: 0,
          cancellable: false,
        }
      : {
          phase: "pay_expired",
          title: "Time to pay ran out",
          line: "This price is no longer held. You can pick a printer again.",
          railIndex: null,
          cancellable: false,
        };
  }
  // Sent, then with Operations: the order sits at initial_payment_review until it is confirmed.
  const checkingPayment = order.state === "awaiting_initial_payment" || order.state === "initial_payment_review";
  if (after && express.status === "accepted" && checkingPayment) {
    return {
      phase: "accepted",
      title: `${capitalise(shop)} accepted`,
      line: "GRIDGO is checking your payment. The price stays held.",
      railIndex: 0,
      cancellable: false,
    };
  }
  switch (express.status) {
    case "sending": {
      if (turn?.state === "moved") {
        return {
          phase: "moved",
          title: `Moved to ${shop}`,
          line: "The first shop could not take it. Same price.",
          railIndex: 0,
          cancellable: true,
        };
      }
      if (!express.acceptBy) {
        return {
          phase: "checking",
          title: !after && order.state === "initial_payment_review" ? "Payment review" : "Checking your order",
          line: after
            ? "Sending it to the shop. You pay once the shop accepts."
            : order.state === "initial_payment_review"
              ? "We’re checking your payment. Your files were checked automatically."
              : "Your files were checked automatically. Waiting for the shop.",
          railIndex: 0,
          cancellable: true,
        };
      }
      return { phase: "sending", title: `Sending to ${shop}…`, line: "Waiting for the shop to accept.", railIndex: 0, cancellable: true };
    }
    case "accepted":
      return { phase: "accepted", title: `${capitalise(shop)} accepted`, line: "Printing starts soon.", railIndex: 1, cancellable: false };
    case "printing":
      return { phase: "printing", title: "Printing", line: `${capitalise(shop)} is printing your files.`, railIndex: 1, cancellable: false };
    case "ready":
      if (pickup) return { phase: "ready", title: "Ready!", line: `Show this code at ${shop}.`, railIndex: 2, cancellable: false };
      // Express stays "ready" until the door; the order's own state says whether a rider has it yet.
      return {
        phase: "on_the_way",
        ...(order.state === "picked_up" || order.state === "out_for_delivery"
          ? { title: "On its way", line: "A rider is bringing your print." }
          : {
              title: "Ready for the rider",
              line: order.state === "rider_assigned" ? "A rider is collecting it from the shop." : "A rider collects it from the shop next.",
            }),
        railIndex: 2,
        cancellable: false,
      };
    case "picked_up":
    case "delivered":
      return {
        phase: "done",
        title: pickup ? "Picked up" : "Delivered",
        line: "Thanks for printing with GRIDGO.",
        railIndex: 3,
        cancellable: false,
      };
    case "cancelled":
      if (express.acceptFlow === 2 && !express.refundRequired) {
        // Accept-first is paid only after a shop accepts. Once a receipt was sent, kept or a pay window
        // closed, a QR transfer may have left the client's bank: the app never says nothing was charged.
        if (receiptKept(order)) return { phase: "cancelled", title: "Cancelled", line: RECEIPT_KEPT.line, railIndex: null, cancellable: false };
        const payWindowClosed = (express.events ?? []).some((event) => event.state === "payment_expired");
        const line = mayHavePaid(order) || payWindowClosed
          ? "This order was cancelled. If you already paid, message GRIDGO with your receipt."
          : "Nothing was charged.";
        return { phase: "cancelled", title: "Cancelled", line, railIndex: null, cancellable: false };
      }
      return {
        phase: "cancelled",
        title: "Cancelled",
        line: (express.declineCount ?? 0) >= 3 || turn?.state === "cancelled" && turn.reason
          ? "No shop could take it this time."
          : "This order was cancelled.",
        railIndex: null,
        cancellable: false,
      };
    default:
      return { phase: "checking", title: "Order placed", line: "GRIDGO is working on it.", railIndex: 0, cancellable: false };
  }
}

function capitalise(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/** "4:32" left for the shop to accept; null once the deadline passed or there is none. */
export function acceptCountdown(acceptBy: string | null | undefined, now: number): string | null {
  if (!acceptBy) return null;
  const left = Date.parse(acceptBy) - now;
  if (!Number.isFinite(left) || left <= 0) return null;
  const seconds = Math.ceil(left / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "482 913": two groups of three, leading zeroes kept. */
export function formatPickupCode(code: string | null | undefined): string | null {
  if (!code || !/^\d{6}$/.test(code)) return null;
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** OpenStreetMap directions to the shop; no map SDK and no key. */
export function directionsUrl(point: { lat: number; lng: number }): string {
  return `https://www.openstreetmap.org/directions?route=%3B${point.lat}%2C${point.lng}`;
}

