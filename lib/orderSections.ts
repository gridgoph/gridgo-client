/**
 * The order screen's shape: one latest-progress docket that opens onto the
 * job's whole history, then three folding sections (gridgo-client#129).
 *
 * Everything here is pure so the screen only composes. What a history row may
 * say is still `lib/orderHistory.ts`; this module only decides which row leads,
 * where each progress photo sits in the story, and the one line a folded
 * section shows in place of its body.
 */

import type { Order, ProductionPhoto } from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { cashOrderLine, isCashOrder } from "@/lib/cash";
import { formatDeadline, parseDeadline } from "@/lib/deadline";
import { paidChanges } from "@/lib/orderChanges";
import type { HistoryRow } from "@/lib/orderHistory";
import { formatPriceRange, orderTotalMinor } from "@/lib/orderState";
import { FINISH_WORD, orderFinish } from "@/lib/orderFinish";
import { describeQuantity } from "@/lib/quantity";
import { VOUCHER_CASH_BLOCKED_TITLE, voucherCashBlocked } from "@/lib/voucherCashBlocked";

/** Every part of the screen that folds. Remembered per section, per phone. */
export type OrderSectionKey = "history" | "specifications" | "artwork" | "payment" | "approval";

/** The steps a shop's photo is taken in: on the press, or checking and packing. */
const MAKING_STATES = ["production", "supplier_self_qc"];

/**
 * Which history row each progress photo belongs under, newest photo first.
 *
 * A photo sits under the last step that had begun when it was taken, so the
 * story reads "On the press" and then the pictures from the press. A photo
 * older than every step belongs to the first one. A photo with no time goes
 * with the newest making step, else the newest step, rather than being lost.
 */
export function photosByHistoryRow(
  rows: readonly HistoryRow[],
  photos: readonly ProductionPhoto[],
): Map<string, ProductionPhoto[]> {
  const byRow = new Map<string, ProductionPhoto[]>();
  if (!rows.length) return byRow;

  const times = rows.map((row) => Date.parse(row.at));
  const making = [...rows].reverse().find((row) => MAKING_STATES.includes(row.state));
  const fallback = (making ?? rows[rows.length - 1]).key;

  for (const photo of photos) {
    const at = Date.parse(photo.at ?? "");
    let key = fallback;
    if (Number.isFinite(at)) {
      key = rows[0].key;
      rows.forEach((row, index) => {
        if (Number.isFinite(times[index]) && times[index] <= at) key = row.key;
      });
    }
    byRow.set(key, [...(byRow.get(key) ?? []), photo]);
  }

  for (const [key, list] of byRow) {
    byRow.set(key, [...list].sort((a, b) => photoTime(b) - photoTime(a)));
  }
  return byRow;
}

function photoTime(photo: ProductionPhoto): number {
  const at = Date.parse(photo.at ?? "");
  return Number.isFinite(at) ? at : 0;
}

/** "3 updates", "1 photo": a count a folded control says out loud. */
export function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A due date in the line under a folded heading: "Due 15 Aug". */
function shortDate(value: string | null | undefined): string | null {
  const date = parseDeadline(value ?? null);
  if (!date) return null;
  return date.toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    day: "numeric",
    month: "short",
  });
}

/**
 * What the job is and when it is wanted, in one line. A finished order is no
 * longer wanted by a date: it says when it was delivered, collected or
 * cancelled instead (`lib/orderFinish.ts`).
 */
export function specificationsSummary(
  order: Pick<Order, "quantity" | "size" | "deadline" | "productionItems"> &
    Partial<Pick<Order, "state" | "timeline" | "issueWindowOpenedAt" | "fulfillmentMode" | "tracker">> & {
      expressOrder?: unknown;
      cancelledAt?: string | null;
    },
  unit: string,
): string {
  const items = order.productionItems ?? [];
  const parts: string[] = [];
  // A line can represent an entire print run. Do not label its count as the
  // order quantity when the receipt counts a different unit.
  if (items.length > 1 || (items.length === 1 && items[0].quantity !== order.quantity)) {
    parts.push(countLabel(items.length, "item", "items"));
  } else {
    // One item: its quantity. Its name is the job's title, already on screen.
    // With no unit the fallback noun is "items", and "2 items" reads as two
    // different things rather than two of one.
    const count = items[0]?.quantity ?? order.quantity;
    const quantity = unit ? describeQuantity(count, unit) : Number.isFinite(Number(count)) ? `Quantity ${count}` : "—";
    if (quantity !== "—") parts.push(quantity);
    if (!items.length && order.size) parts.push(order.size);
  }
  const finish = order.state ? orderFinish({ ...order, state: order.state }) : null;
  if (finish) {
    const day = shortDate(finish.at);
    parts.push(day ? `${FINISH_WORD[finish.kind]} ${day}` : FINISH_WORD[finish.kind]);
  } else {
    const due = shortDate(order.deadline);
    if (due) parts.push(`Due ${due}`);
  }
  return parts.join(" · ") || "Order details and deadline";
}

/** How many files and links travel with the job. */
export function artworkSummary({
  files,
  links,
  inProof,
}: {
  files: number;
  links: number;
  inProof: boolean;
}): string {
  if (inProof && !links) return "See proof in Status";
  const parts: string[] = [];
  if (files) parts.push(countLabel(files, "file", "files"));
  if (links) parts.push(countLabel(links, "design link", "design links"));
  return parts.join(" · ") || "None added";
}

/** Cash covers checkout only. The server collects priced changes separately by QR. */
export function cashCheckoutAmount(order: Order): string | null {
  if (!isCashOrder(order) || order.totalMinor == null || (order.supplementalTotalMinor ?? 0) <= 0) return null;
  return order.cash?.status === "collected" || order.cash?.status === "due" ? formatPhp(order.totalMinor) : null;
}

/**
 * The total a client pays, or the estimate before there is one. Fee-inclusive
 * like every figure a client reads; GRIDGO's cut is never its own peso amount.
 */
export function paymentSummary(order: Order): string {
  const total = orderTotalMinor(order);
  // Cannot be paid in cash: said while folded, never a cash or "not paid" line.
  if (voucherCashBlocked(order)) return `${VOUCHER_CASH_BLOCKED_TITLE}${total != null ? ` · ${formatPhp(total)}` : ""}`;
  const cash = cashOrderLine(order);
  const supplement = order.supplementalTotalMinor;
  if (cash && supplement != null && supplement > 0 && total != null) {
    const checkout = cashCheckoutAmount(order);
    const totalLine = `Total ${formatPhp(total)}`;
    if (!checkout) return `${cash} · ${totalLine}`;
    const collected = order.cash?.status === "collected";
    const cashLine = collected ? `Paid ${checkout} in cash on delivery` : `${checkout} due on delivery`;
    // Keep the split without naming a method if the applied requests are missing.
    const changes = paidChanges(order).length
      ? `${formatPhp(supplement)} ${collected ? "by QR" : "paid by QR"}`
      : `Changes ${formatPhp(supplement)}`;
    return `${cashLine} · ${changes} · ${totalLine}`;
  }
  if (cash) return `${cash}${total != null ? ` · ${formatPhp(total)}` : ""}`;
  if (total != null) return `Total ${formatPhp(total)}`;
  const range = order.priceRange;
  if (range) {
    return `Estimate ${formatPriceRange(range.subtotalMinMinor, range.subtotalMaxMinor)}`;
  }
  return "Priced once a shop takes the job";
}

/*
  The order once it is with the client (report 5A28D524). The screen leads
  with three things — the check window and its countdown (or, once it has
  closed, that the job is complete), the rating, and a way to get help — and
  everything else sits one tap away in Details.
*/

/** The action zones the received view is built around. Anything else keeps the full screen. */
const RECEIVED_ZONES: readonly (string | null)[] = ["issue", "rate", null];

/**
 * Whether the order screen opens on the received view: the order is in its
 * check window or finished, and nothing louder holds it. A refund hold, a
 * shop that cannot carry on, or a payment still asked for or being checked
 * owns the screen as before.
 */
export function showsReceivedView(
  order: Pick<Order, "state" | "refundHold">,
  actionZone: string | null,
): boolean {
  const received = ["issue_window_open", "completed", "payout_released"].includes(order.state);
  if (!received || order.refundHold) return false;
  return RECEIVED_ZONES.includes(actionZone);
}

/**
 * Accessibility hint for the Help tab, including any refund deadline.
 */
export function helpSummary({
  refund,
  refundUntil,
  riderChat,
  shopChat = false,
}: {
  refund: boolean;
  /** `deadlineAt` of an eligible refund entry, when it has one. */
  refundUntil: string | null;
  riderChat: boolean;
  /** The masked conversation with the print shop is there to open (#246). */
  shopChat?: boolean;
}): string {
  const people = [shopChat ? "the print shop" : null, riderChat ? "your rider" : null, "GRIDGO"].filter(Boolean);
  const who = people.length > 2 ? `${people.slice(0, -1).join(", ")} or ${people.at(-1)}` : people.join(" or ");
  if (refund && refundUntil) return `Request a refund until ${formatDeadline(refundUntil)}, or message ${who}`;
  if (refund) return `Request a refund, or message ${who}`;
  return people.length > 1 ? `Message ${who}` : "Message GRIDGO about this order";
}

/** Accessibility hint for the Details tab on a received order. */
export const RECEIVED_DETAILS_SUMMARY = "History, specifications, artwork and payment";
