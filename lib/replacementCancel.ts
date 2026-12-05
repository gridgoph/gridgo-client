import type { Notification, Order } from "@/lib/api";

/**
 * A paid Express file replacement the shop refused, did not answer in time, or
 * could not price: GRIDGO cancels the order and refunds it (EFF9504F). The
 * server keeps the order's state where it was (`payment_authorized`) and
 * raises the refund itself, so every client surface reads the outcome from the
 * order's `fileReplacement` record here — one wording, never "you requested a
 * refund" or "the job is paused".
 *
 * No imports beyond types: `lib/orderState.ts` and the inbox both use this.
 */
export function replacementCancelled(order: Pick<Order, "expressOrder"> | null | undefined): boolean {
  const refund = order?.expressOrder?.fileReplacement?.refund;
  return !!refund && refund.status !== "paid";
}

/** "The shop didn't answer in time, so this order is cancelled." */
export function replacementCauseLine(shopAnswer: string | null | undefined): string {
  switch (shopAnswer) {
    case "timed_out":
      return "The shop didn't answer in time, so this order is cancelled.";
    case "no_shop_price":
      return "The shop has no price for your new file, so this order is cancelled.";
    default:
      return "The shop couldn't take your new file, so this order is cancelled.";
  }
}

const CASH_BACK = "GRIDGO is returning what you paid.";
const NO_CASH = "You paid with a voucher, so no money is sent back.";

/** The order's waiting line while the replacement refund is open. */
export function replacementCancelledLine(order: Pick<Order, "expressOrder">): string | null {
  const record = order.expressOrder?.fileReplacement;
  if (!replacementCancelled(order)) return null;
  return `${replacementCauseLine(record?.latest?.shopAnswer)} ${record?.refund?.amountMinor === 0 ? NO_CASH : CASH_BACK}`;
}

const REFUSAL_TYPES: Record<string, string> = {
  express_file_replacement_declined: "declined",
  express_file_replacement_timed_out: "timed_out",
  express_file_replacement_no_shop_price: "no_shop_price",
};

const REFUSAL_TITLES: Record<string, string> = {
  declined: "The shop couldn't take your new file",
  timed_out: "The shop didn't answer in time",
  no_shop_price: "The shop has no price for your new file",
};

/**
 * Client copy for a replacement notification. gridgo-api writes one body for
 * client, shop and Operations alike ("Do not print this order…"), and the
 * refund it raises arrives as an ordinary `refund_requested` row with nothing
 * to tell it apart — except the refusal row for the same job beside it, which
 * is why the job's other rows are passed in.
 */
export function replacementNotificationCopy(
  notification: Notification,
  jobRows: Notification[] = [],
): { title: string; body: string } | null {
  const type = notification.type ?? "";
  if (type === "express_file_replacement_sent") {
    return { title: "New file sent to the shop", body: "The shop has 1 minute to accept it. Open the order to follow it." };
  }
  if (type === "express_file_replacement_accepted") {
    return { title: "The shop accepted your new file", body: "Your order is printed from the new file." };
  }
  const rows = [notification, ...jobRows];
  const refusal = rows.map((row) => REFUSAL_TYPES[row.type ?? ""]).find(Boolean);
  if (REFUSAL_TYPES[type] || (type === "refund_requested" && refusal)) {
    const refunded = rows.some((row) => row.type === "refund_requested");
    return {
      title: REFUSAL_TITLES[refusal ?? "declined"],
      body: refunded
        ? "This order is cancelled. GRIDGO is returning what you paid. Open it to add your receiving QR."
        : "Open the order to see what happens next.",
    };
  }
  if (type.startsWith("express_file_replacement_")) {
    return { title: "Your file change was updated", body: "Open the order to see where it stands." };
  }
  return null;
}
