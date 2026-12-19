import type { Notification, Order } from "@/lib/api";
import { replacementRefundHeadline } from "@/lib/expressReplacement";
import { presentNotification, timelineRows } from "@/lib/notificationPresentation";
import { orderStateMeta, orderWaitingOn } from "@/lib/orderState";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { refund } from "@/test/refundFixtures";

/*
 * UI/UX re-check of #539 (N1, N2): after a paid replacement is refused or times
 * out, every client surface says what happened — the order is cancelled and the
 * money is coming back — never "you requested a refund" or "the job is paused".
 */
function refused(shopAnswer: string, amountMinor = 3250): Order {
  return acceptFirstOrder(
    { state: "payment_authorized", refundHold: true } as Partial<Order>,
    {
      status: "accepted",
      fileReplacement: {
        changesLeft: 1,
        locked: false,
        pending: null,
        latest: { id: "replace", shopAnswer },
        refund: { id: "refund_1", status: "owed", amountMinor },
      },
    },
  );
}

it("reads a refused replacement as cancelled with a refund in progress, never as payment confirmed", () => {
  expect(orderStateMeta(refused("declined"))).toEqual({ label: "Cancelled · refund in progress", tone: "error", icon: "circle-x" });
  expect(orderWaitingOn(refused("declined"))).toBe(
    "The shop couldn't take your new file, so this order is cancelled. GRIDGO is returning what you paid.",
  );
});

it("says the shop did not answer in time on a timeout", () => {
  expect(orderWaitingOn(refused("timed_out"))).toBe(
    "The shop didn't answer in time, so this order is cancelled. GRIDGO is returning what you paid.",
  );
  expect(replacementRefundHeadline(refund({ destination: null }), 3250, "timed_out")?.detail).toMatch(
    /^The shop didn't answer in time, so this order is cancelled\./,
  );
});

it("never promises money back on a voucher-only order", () => {
  expect(orderWaitingOn(refused("declined", 0))).toBe(
    "The shop couldn't take your new file, so this order is cancelled. You paid with a voucher, so no money is sent back.",
  );
});

it("leaves an order with no replacement refund as before", () => {
  const plain = acceptFirstOrder(
    { state: "payment_authorized", payments: { initial: { amountMinor: 4350, method: "qr_manual", status: "confirmed" } } } as Partial<Order>,
    { status: "accepted" },
  );
  expect(orderStateMeta(plain).label).toBe("Downpayment confirmed");
  expect(orderWaitingOn(plain)).toMatch(/starts production next/);
});

const at = "2026-12-05T12:00:00.000Z";
const row = (type: string, title: string, body: string, id: string): Notification => ({
  id, userId: "u", type, orderId: "ord_1", orderState: "payment_authorized", title, body, read: false, at,
});
const refundRow = row("refund_requested", "Client refund", "A refund was requested. Work and payouts are paused.", "n1");
const timedOut = row(
  "express_file_replacement_timed_out",
  "Replacement file could not be accepted",
  "Do not print this order. Operations will reconcile the payment before another shop is asked.",
  "n2",
);

it("tells the inbox what happened when a refund row sits beside a timed-out replacement", () => {
  const items = [refundRow, timedOut];
  for (const item of items) {
    const shown = presentNotification(item, { jobRows: items });
    expect(shown.title).toBe("The shop didn't answer in time");
    expect(shown.body).toBe("This order is cancelled. Open it to see your refund and what happens next.");
    expect(`${shown.title} ${shown.body}`).not.toMatch(/paused|requested|Do not print|reconcile/);
  }
  expect(timelineRows(items, Date.parse(at)).filter((r) => r.kind === "entry").map((r) => r.title)).toEqual([
    "The shop didn't answer in time",
    "The shop didn't answer in time",
  ]);
});

it("never shows the shop's instruction on a replacement row, even alone", () => {
  const shown = presentNotification(timedOut);
  expect(shown.title).toBe("The shop didn't answer in time");
  expect(shown.body).not.toMatch(/Do not print|reconcile/);
});

it("keeps an ordinary refund request's copy", () => {
  expect(presentNotification(refundRow, { jobRows: [refundRow] }).title).toBe("Refund requested");
});

/* Code re-check at e81e352c. */
it("never promises cash or asks for a QR in Alerts: the inbox has no amount to tell a voucher from cash", () => {
  const items = [refundRow, timedOut];
  for (const item of items) {
    const shown = presentNotification(item, { jobRows: items });
    expect(shown.body).toBe("This order is cancelled. Open it to see your refund and what happens next.");
    expect(shown.body).not.toMatch(/returning|QR/);
  }
});

it("pairs a refund row with a refusal only when the server wrote them together", () => {
  const earlier = { ...refundRow, id: "n0", at: "2026-12-04T09:00:00.000Z" };
  const items = [timedOut, earlier];
  expect(presentNotification(earlier, { jobRows: items }).title).toBe("Refund requested");
  expect(timelineRows(items, Date.parse(at)).filter((r) => r.kind === "entry").map((r) => r.title)).toEqual([
    "The shop didn't answer in time",
    "Refund requested",
  ]);
});

it("says a settled voucher remedy needed no transfer, never 'see when the money is sent'", () => {
  const settled = acceptFirstOrder(
    { state: "cancelled", refundDisposition: "cancelled" } as Partial<Order>,
    {
      status: "accepted",
      fileReplacement: {
        changesLeft: 1, locked: false, pending: null,
        latest: { id: "replace", shopAnswer: "timed_out" },
        refund: { id: "refund_1", status: "paid", amountMinor: 0 },
      },
    },
  );
  expect(orderWaitingOn(settled)).toBe(
    "The shop didn't answer in time, so this order is cancelled. You paid with a voucher, so no money needed to be sent back.",
  );
});
