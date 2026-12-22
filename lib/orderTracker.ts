/**
 * The live tracker GRIDGO puts on every order (gridgo-api
 * `docs/ORDER_TRACKING_API.md`, report 83C6494A), and the "I'm on my way"
 * pickup PIN of an Express pickup (`docs/EXPRESS_API.md#on-my-way-and-pickup-pin`).
 *
 * This is the only place `order.tracker` is read, and every field is read
 * defensively: an older GRIDGO sends no tracker and nothing is drawn. Names
 * are the first names GRIDGO chose — never a guess made on this phone. The
 * step words are the shop app's (gridgo-supplier#314), so both sides of the
 * counter read the same story.
 */

import type { ExpressOrder, ExpressPrintSetting, Order } from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { metresLine } from "@/lib/acceptFirst";
import { pickupWalkWords } from "@/lib/express";
import { clockOf, readyByLabel } from "@/lib/readyClock";
import { PLAN_SIZES, PLAN_TYPES } from "@/lib/expressPreview";
import { orderLine } from "@/lib/printerMap";
import { paymentInstallment, paysInFull } from "@/lib/payment";
import {
  VOUCHER_CASH_BLOCKED_PAY,
  voucherCashBlocked,
  type VoucherCashBlocked,
} from "@/lib/voucherCashBlocked";

export type TrackerStepKey = "sent" | "accepted" | "printing" | "ready" | "on_the_way" | "picked_up" | "delivered";
export type TrackerStepStatus = "done" | "current" | "upcoming" | "cancelled";
export type ProgressUnit = "pages" | "copies" | "pieces";

export type TrackerProgress = { done: number; total: number; unit: ProgressUnit };

export type TrackerStep = {
  key: TrackerStepKey;
  status: TrackerStepStatus;
  at: string | null;
  /** Ready's promised time while it has not happened. */
  expectedAt: string | null;
  byFirstName: string | null;
  progress: TrackerProgress | null;
};

export type TrackerQuickMessage = { code: string; text: string; needsTime: boolean };

export type Tracker = {
  status: string;
  readyBy: string | null;
  steps: TrackerStep[];
  /** Express pickup only: the hand-over this order uses and the walk estimate once tapped. */
  pickup: {
    handover: string | null;
    onMyWayAvailable: boolean;
    onMyWayAt: string | null;
    walkMinutes: number | null;
    /** The order cannot be paid in cash or handed over (`lib/voucherCashBlocked.ts`). */
    voucherCashBlocked: VoucherCashBlocked | null;
  } | null;
  quickMessages: TrackerQuickMessage[];
  ratingDue: boolean;
};

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const KEYS = new Set<TrackerStepKey>(["sent", "accepted", "printing", "ready", "picked_up", "delivered"]);
const STATUSES = new Set<TrackerStepStatus>(["done", "current", "upcoming", "cancelled"]);
const UNITS = new Set<ProgressUnit>(["pages", "copies", "pieces"]);

function readProgress(raw: unknown): TrackerProgress | null {
  const row = obj(raw);
  if (!row) return null;
  const { done, total } = row;
  if (!Number.isSafeInteger(done) || !Number.isSafeInteger(total)) return null;
  if ((total as number) < 1 || (done as number) < 0 || (done as number) > (total as number)) return null;
  const unit = UNITS.has(row.unit as ProgressUnit) ? (row.unit as ProgressUnit) : "pieces";
  return { done: done as number, total: total as number, unit };
}

function readStep(raw: unknown): TrackerStep | null {
  const row = obj(raw);
  if (!row || !KEYS.has(row.key as TrackerStepKey)) return null;
  return {
    key: row.key as TrackerStepKey,
    status: STATUSES.has(row.status as TrackerStepStatus) ? (row.status as TrackerStepStatus) : "upcoming",
    at: str(row.at),
    expectedAt: str(row.expectedAt),
    byFirstName: str(row.byFirstName),
    progress: readProgress(row.progress),
  };
}

/** The tracker, or null when GRIDGO sent none. */
/**
 * The first payment is due again because Operations refused the last one: the
 * order went back to waiting on it (gridgo-api restores `not_submitted` and
 * records `rejectedAt` / `rejectionReason`). A first-time payment is not this.
 */
export function firstPaymentDueAfterRejection(order: Pick<Order, "payments">): boolean {
  const initial = paymentInstallment(order, "downpayment");
  if (!initial || !["not_submitted", "rejected"].includes(initial.status)) return false;
  return initial.status === "rejected" || Boolean(initial.rejectedAt || initial.rejectionReason);
}

/**
 * Whether the order view offers Track order. A paused job has nothing moving
 * (UX review C-24), a finished one has nothing left, and nothing has started
 * while the first payment is being checked (prodqa 1206) or is due again after
 * Operations refused it (dev run, 6 Dec). A first-time unpaid order keeps it.
 */
export function trackerOffered(
  tracker: Pick<Tracker, "status"> | null,
  context: { paused: boolean; paymentUnderReview: "downpayment" | "balance" | null; firstPaymentRejected?: boolean },
): boolean {
  if (!tracker || context.paused || context.paymentUnderReview === "downpayment" || context.firstPaymentRejected) return false;
  return !["picked_up", "delivered", "cancelled"].includes(tracker.status);
}

/** An explicit false closes a review. Older trackers omit this field altogether. */
export function ratingOffered(order: { tracker?: unknown }): boolean | null {
  const flag = obj(order.tracker)?.ratingDue;
  return typeof flag === "boolean" ? flag : null;
}

export function trackerOf(order: { tracker?: unknown } | null | undefined): Tracker | null {
  const raw = obj(order?.tracker);
  if (!raw || !Array.isArray(raw.steps)) return null;
  const steps = raw.steps.map(readStep).filter((step): step is TrackerStep => step != null);
  if (!steps.length) return null;
  const pickup = obj(raw.pickup);
  // A blocked order offers no on-the-way tap and keeps no walk, whatever else came with it.
  const blocked = pickup ? voucherCashBlocked({ tracker: raw }) : null;
  const quick = Array.isArray(raw.quickMessages) ? raw.quickMessages : [];
  return {
    status: str(raw.status) ?? "",
    readyBy: str(raw.readyBy),
    steps,
    pickup: pickup
      ? {
          handover: str(pickup.handover),
          onMyWayAvailable: pickup.onMyWayAvailable === true && !blocked,
          onMyWayAt: blocked ? null : str(pickup.onMyWayAt),
          walkMinutes: blocked ? null : num(pickup.walkMinutes),
          voucherCashBlocked: blocked,
        }
      : null,
    quickMessages: quick.flatMap((entry) => {
      const row = obj(entry);
      const code = str(row?.code);
      const text = str(row?.text);
      return code && text ? [{ code, text, needsTime: row?.needsTime === true }] : [];
    }),
    ratingDue: raw.ratingDue === true,
  };
}

/**
 * GRIDGO's steps stop at "ready" until the door. Once the order's own state says
 * a rider has it, the ride is a step of its own, so the tracker and the order
 * page say the same (rel731 A-42).
 */
export function withRide(tracker: Tracker, order: Pick<Order, "fulfillmentMode" | "state">): Tracker {
  if (order.fulfillmentMode !== "delivery" || !["picked_up", "out_for_delivery"].includes(order.state)) return tracker;
  const at = tracker.steps.findIndex((step) => step.key === "ready");
  if (at < 0 || tracker.steps.some((step) => step.key === "delivered" && step.status !== "upcoming")) return tracker;
  const steps = tracker.steps.map((step, index) => (index === at ? { ...step, status: "done" as const } : step));
  steps.splice(at + 1, 0, { key: "on_the_way", status: "current", at: null, expectedAt: null, byFirstName: null, progress: null });
  return { ...tracker, steps };
}

/** The server's ready time for this order: live tracker estimate when present, else the order's client promise. */
export function orderReadyAt(order: { promiseBy?: string | null; tracker?: unknown } | null | undefined): string | null {
  if (!order) return null;
  return trackerOf(order)?.readyBy ?? order.promiseBy ?? null;
}

export { clockOf, readyByLabel } from "@/lib/readyClock";

/**
 * The step's name. Sent names the shop on Express, where the client chose it;
 * every other order keeps GRIDGO as the counter and never names a shop.
 */
export function stepTitle(step: TrackerStep, input: { delivery: boolean; shop: string | null }): string {
  switch (step.key) {
    case "sent":
      return input.shop ? `Sent to ${input.shop}` : "Sent to the printer";
    case "accepted":
      return "Accepted";
    case "printing":
      return "Printing";
    case "ready":
      return input.delivery ? "Ready for the rider" : "Ready for pickup";
    case "on_the_way":
      return "On its way";
    case "picked_up":
      return "Picked up";
    case "delivered":
      return "Delivered";
  }
}

/**
 * The line under a step: "2:41 PM · by Joan", "Started 2:50 PM · Antonette",
 * "about 3:30 PM" for a ready time still to come, and the PIN hint under a
 * pickup still to come. Null when there is nothing true to say yet.
 */
export function stepDetail(step: TrackerStep, input: { pin: boolean; now?: number } = { pin: false }): string | null {
  const time = clockOf(step.at);
  if (step.key === "printing") {
    return [time ? `Started ${time}` : null, step.byFirstName].filter(Boolean).join(" · ") || null;
  }
  if (step.status === "upcoming" && step.key === "ready") {
    // A promise on another day says the day too.
    const expected = input.now != null ? readyByLabel(step.expectedAt, input.now) : clockOf(step.expectedAt);
    return expected ? `about ${expected}` : null;
  }
  if (step.status === "upcoming" && step.key === "picked_up") {
    return input.pin ? "Show your PIN at the counter" : null;
  }
  const by = step.byFirstName ? `by ${step.byFirstName}` : null;
  return [time, by].filter(Boolean).join(" · ") || null;
}

const SINGULAR: Record<ProgressUnit, string> = { pages: "page", copies: "copy", pieces: "piece" };

/** "60 of 100 pages". */
export function progressLine(progress: TrackerProgress): string {
  const unit = progress.total === 1 ? SINGULAR[progress.unit] : progress.unit;
  return `${progress.done} of ${progress.total} ${unit}`;
}

/** The share of the bar to fill, 0–1. */
export function progressShare(progress: TrackerProgress): number {
  return progress.total > 0 ? Math.min(1, Math.max(0, progress.done / progress.total)) : 0;
}

/* ------------------------------------------------------------------ */
/* Express pickup with the "I'm on my way" PIN                          */
/* ------------------------------------------------------------------ */

type PinOrder = Pick<Order, "fulfillmentMode" | "expressOrder"> & { tracker?: unknown };

/** This order hands over with the PIN shown after I'm on my way (not the old counter code). */
export function usesPickupPin(order: PinOrder): boolean {
  if (order.fulfillmentMode === "delivery") return false;
  const express = order.expressOrder;
  return express?.pickupHandover === "on_my_way_pin" || trackerOf(order)?.pickup?.handover === "on_my_way_pin";
}

export type PinStage =
  /** Accepted or printing: the order received screen. */
  | "received"
  /** Ready, I'm on my way not tapped yet. */
  | "ready"
  /** Tapped: the PIN is on screen. */
  | "on_my_way"
  /** Handed over, cancelled, blocked or anything else: the order screen as before. */
  | "other";

export function pinStage(order: PinOrder): PinStage {
  // An order that cannot be paid in cash is never on the way and shows no PIN (voucherCashBlocked).
  if (!usesPickupPin(order) || voucherCashBlocked(order)) return "other";
  const express = order.expressOrder as ExpressOrder;
  switch (express.status) {
    case "accepted":
    case "printing":
      return "received";
    case "ready":
      return express.onMyWay?.at || express.pickupPinIssued ? "on_my_way" : "ready";
    default:
      return "other";
  }
}

/** The six digits as two groups of three, leading zeroes kept; null when there is no PIN to show. */
export function pinGroups(pin: string | null | undefined): [string[], string[]] | null {
  if (!pin || !/^\d{6}$/.test(pin)) return null;
  return [pin.slice(0, 3).split(""), pin.slice(3).split("")];
}

/** "Sample Print Hub knows you're coming · ~6 min walk" (same short-walk rule as Express cards). */
export function comingLine(
  shop: string,
  walkMinutes: number | null | undefined,
  distanceMeters?: number | null,
): string {
  const walk = pickupWalkWords({
    fulfilment: "pickup",
    distanceMeters,
    walkingTimeMinutes: walkMinutes,
    approximate: true,
  });
  return walk ? `${shop} knows you're coming · ${walk}` : `${shop} knows you're coming`;
}

export type CounterPay = {
  /** "Pay at the counter", "Paid" or "Payment sent". */
  label: string;
  /** "₱43.50 cash", "₱43.50". */
  value: string;
  /** The order received summary's Pay row: "Cash at pickup", "Paid", "GRIDGO is checking". */
  summary: string;
  cash: boolean;
  /**
   * The one rule every Express pickup screen marks Pay done by: GRIDGO confirmed
   * the money, or nothing is due. A receipt still being checked, a rejected one
   * and cash still owed at the counter leave Pay current.
   */
  paid: boolean;
};

/**
 * What the client still owes at the counter. Cash at pickup is paid there;
 * a QR payment reads Paid only once GRIDGO confirmed it — a sent receipt is
 * not a payment yet (honest-state rule).
 */
/** GRIDGO confirmed the money for this order: the up-front payment, or the Express payment. */
export function paymentConfirmed(order: Pick<Order, "expressOrder" | "payments">): boolean {
  const record = order.payments?.initial ?? order.payments?.downpayment;
  return record?.status === "confirmed" || order.expressOrder?.payment?.status === "confirmed";
}

/**
 * The confirmed money covers the whole order (review of #568, C7): the
 * Express payment, or a confirmed up-front payment with no balance to come,
 * or one whose balance is confirmed too. A confirmed downpayment with a
 * balance still due is `paymentConfirmed`, not paid in full.
 */
export function paidInFull(
  order: Pick<Order, "expressOrder" | "payments"> & Partial<Pick<Order, "downpaymentPercent" | "balanceMinor">>,
): boolean {
  if (order.expressOrder?.payment?.status === "confirmed") return true;
  if (paymentInstallment(order, "downpayment")?.status !== "confirmed") return false;
  return paysInFull(order) || paymentInstallment(order, "balance")?.status === "confirmed";
}

export function counterPay(
  order: Pick<Order, "totalMinor" | "expressOrder" | "payments"> & Partial<Pick<Order, "state">> & { tracker?: unknown },
): CounterPay {
  const express = order.expressOrder;
  // Checked before the stored method: a copy read before GRIDGO dropped it still says cash.
  if (voucherCashBlocked(order)) {
    return { label: "Pay", value: VOUCHER_CASH_BLOCKED_PAY, summary: VOUCHER_CASH_BLOCKED_PAY, cash: false, paid: false };
  }
  const dueMinor = express?.money?.totalMinor ?? order.totalMinor ?? 0;
  const amount = formatPhp(dueMinor);
  const confirmed = paymentConfirmed(order);
  if (express?.payment?.method === "cash_at_pickup" && !confirmed) {
    return { label: "Pay at the counter", value: `${amount} cash`, summary: "Cash at pickup", cash: true, paid: false };
  }
  if (confirmed) return { label: "Paid", value: amount, summary: "Paid", cash: false, paid: true };
  if (dueMinor <= 0) return { label: "Nothing to pay", value: amount, summary: "Nothing to pay", cash: false, paid: true };
  return { label: "Payment sent · GRIDGO is checking", value: amount, summary: "GRIDGO is checking", cash: false, paid: false };
}

/** "12 pages · A4 · B&W" from the order's own settings and GRIDGO's page count. */
export function printLine(order: Pick<Order, "expressOrder">): string | null {
  const express = order.expressOrder;
  const settings: ExpressPrintSetting[] = express?.printSettings ?? [];
  if (!settings.length) return null;
  const pages = express?.money?.printedPages ?? settings.reduce((sum, row) => sum + (row.pages?.printed ?? 0) * (row.copies || 1), 0);
  // A per-page job may use both inks even when the legacy switch says "colour".
  const perPage = settings.some((row) => row.printVersion === 2);
  const prints = settings.map((row) => ({
    paper: row.paper,
    colour: row.colour,
    product: row.productType,
    colourMode: row.colourMode,
    planSize: PLAN_SIZES.find((entry) => entry.value === row.paper)?.value,
    planType: PLAN_TYPES.find((entry) => entry.value === row.planType)?.value,
  }));
  return orderLine(prints, pages || null, false, perPage);
}

/**
 * The tracker card's product line: "12 pages · A4 · B&W · PrintHub Matina ·
 * 350 m" on Express; title, size and quantity elsewhere, with no shop named.
 */
export function trackerProductLine(
  order: Pick<Order, "expressOrder" | "title" | "size" | "quantity"> & { unit?: string | null },
  shop: { name: string | null; distanceMeters: number | null } | null,
): string {
  if (order.expressOrder) {
    return [printLine(order), shop?.name ?? null, metresLine(shop?.distanceMeters ?? null)].filter(Boolean).join(" · ");
  }
  const quantity = order.quantity ? `${order.quantity}${order.unit ? ` ${order.unit}` : " pcs"}` : null;
  return [order.title || null, order.size || null, quantity].filter(Boolean).join(" · ");
}

/** The report's quick messages, in its order, for where the client stands. */
const READY_CODES = ["there_in_10", "keep_until"];
const ON_MY_WAY_CODES = ["im_here", "running_late", "thank_you"];

export function quickMessagesFor(tracker: Tracker | null, stage: PinStage): TrackerQuickMessage[] {
  const codes = stage === "ready" ? READY_CODES : stage === "on_my_way" ? ON_MY_WAY_CODES : [];
  const offered = tracker?.quickMessages ?? [];
  return codes.flatMap((code) => offered.find((entry) => entry.code === code) ?? []);
}

/**
 * "Please keep it until 5 PM": the first full hour at least an hour away, in
 * Davao. Returns the label for the chip and the `HH:MM` GRIDGO takes.
 */
export function keepUntil(now: number): { label: string; time: string } {
  const hour = Number(
    new Date(now + 60 * 60_000).toLocaleString("en-US", { timeZone: "Asia/Manila", hour: "numeric", hour12: false }),
  );
  const minute = Number(new Date(now).toLocaleString("en-US", { timeZone: "Asia/Manila", minute: "numeric" }));
  const target = (minute === 0 ? hour : hour + 1) % 24;
  const twelve = target % 12 === 0 ? 12 : target % 12;
  return { label: `${twelve} ${target < 12 ? "AM" : "PM"}`, time: `${String(target).padStart(2, "0")}:00` };
}

/** A quick message's text for its chip: the {time} placeholder filled. */
export function quickMessageText(message: TrackerQuickMessage, now: number): string {
  return message.text.replace("{time}", keepUntil(now).label);
}

/** Express pickup errors a client can meet, in plain words. */
export function onMyWayErrorLine(code: string | null): string {
  switch (code) {
    case "express_not_ready":
      return "Your print is not ready yet. We'll tell you when it is.";
    case "express_on_my_way_unavailable":
      return "This order uses the pickup code instead. Show it at the counter.";
    case "quick_message_unavailable":
      return "That message can't be sent right now.";
    case "express_voucher_cash_unavailable":
      return "This order cannot be paid in cash because the voucher pays part of the printing. Do not go to the shop to pay. GRIDGO will contact you.";
    default:
      return "That did not go through. Try again.";
  }
}
