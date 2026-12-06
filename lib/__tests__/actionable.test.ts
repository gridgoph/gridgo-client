import type { Order } from "@/lib/api";
import { needsClientNow, nextActionDeadline } from "@/lib/actionable";
import { filterCounts, visibleOrders } from "@/lib/orderList";

// Review of #555 (B3): Home's notice, its count, the Needs you filter and its chip judge one set, on GRIDGO's time.
const base = { createdAt: "2026-12-06T03:00:00+08:00", updatedAt: "2026-12-06T03:00:00+08:00", timeline: [] };
const correction = { ...base, id: "correction", title: "Flyers", state: "client_correction" } as unknown as Order;
const printing = (id: string) => ({ ...base, id, title: id, state: "production" }) as unknown as Order;
const expressPay = (payBy: string) =>
  ({
    ...base,
    id: `pay-${payBy}`,
    title: "Docs",
    state: "awaiting_initial_payment",
    payments: { initial: { amountMinor: 690, status: "not_submitted" } },
    expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy },
  }) as unknown as Order;

const PAY_BY = "2026-12-06T03:40:00+08:00";
const known = (iso: string) => ({ now: Date.parse(iso), known: true });

it("drops an Express payment from the needs-you set once GRIDGO's time passes its deadline", () => {
  expect(needsClientNow(expressPay(PAY_BY), known("2026-12-06T03:39:59+08:00"))).toBe(true);
  expect(needsClientNow(expressPay(PAY_BY), known("2026-12-06T03:40:00+08:00"))).toBe(false);
  // A phone clock GRIDGO never set closes nothing.
  expect(needsClientNow(expressPay(PAY_BY), { now: Date.parse("2026-12-06T05:00:00+08:00"), known: false })).toBe(true);
  expect(needsClientNow(correction, known("2026-12-06T05:00:00+08:00"))).toBe(true);
});

it("gives the Needs you filter and its chip the same set as Home", () => {
  const orders = [correction, expressPay(PAY_BY), printing("p1"), printing("p2")];
  const after = known("2026-12-06T03:41:00+08:00");
  expect(filterCounts(orders, after).needs_you).toBe(1);
  expect(visibleOrders(orders, { filter: "needs_you", sort: "recent", query: "" }, after).map((o) => o.id)).toEqual(["correction"]);
  expect(filterCounts(orders, known("2026-12-06T03:39:00+08:00")).needs_you).toBe(2);
});

it("names the first deadline still ahead, so Home can wake exactly then", () => {
  const orders = [correction, expressPay(PAY_BY), expressPay("2026-12-06T03:45:00+08:00")];
  expect(nextActionDeadline(orders, known("2026-12-06T03:39:00+08:00"))).toBe(Date.parse(PAY_BY));
  expect(nextActionDeadline(orders, known("2026-12-06T03:41:00+08:00"))).toBe(Date.parse("2026-12-06T03:45:00+08:00"));
  expect(nextActionDeadline(orders, known("2026-12-06T03:50:00+08:00"))).toBeNull();
  expect(nextActionDeadline(orders, { now: 0, known: false })).toBeNull();
});
