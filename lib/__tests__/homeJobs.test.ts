import type { Order } from "@/lib/api";
import { HOME_FINISHED_LIMIT, HOME_IN_PROGRESS_LIMIT, homeJobs, homeNotice, isFinishedOrderState, moreNeedingYou } from "@/lib/homeJobs";
import { orderNeedsClient } from "@/lib/orderState";

function order(id: string, state: string, overrides: Partial<Order> = {}): Order {
  return {
    id,
    clientId: "user_client",
    supplierId: "user_supplier",
    riderId: null,
    state,
    productId: "prod_tarpaulin",
    title: id,
    quantity: 1,
    size: "3x6 ft",
    material: "13oz tarpaulin",
    deadline: null,
    address: "JP Laurel Ave",
    zone: "davao_central",
    subtotalMinor: 110000,
    deliveryFeeMinor: 2500,
    totalMinor: 112500,
    downpaymentMinor: 84375,
    balanceMinor: 28125,
    paymentMethod: "qr_manual",
    paymentStatus: "downpayment_confirmed",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-08-08T10:00:00+08:00",
    updatedAt: "2026-08-09T10:00:00+08:00",
    timeline: [],
    ...overrides,
  };
}

const ids = (orders: Order[]) => orders.map((o) => o.id);

describe("homeJobs", () => {
  it("splits jobs into waiting on the client, in progress and finished", () => {
    const jobs = homeJobs([
      order("done", "completed"),
      order("printing", "production"),
      order("proof", "proof_approval"),
      order("arrived", "delivered"),
      order("riding", "out_for_delivery"),
      order("check", "issue_window_open"),
    ]);

    expect(ids(jobs.needsYou)).toEqual(["proof", "check"]);
    expect(ids(jobs.inProgress)).toEqual(["printing", "riding"]);
    expect(ids(jobs.finished)).toEqual(["done", "arrived"]);
  });

  it("keeps every waiting job but caps the other two groups", () => {
    const orders = [
      ...Array.from({ length: 5 }, (_, i) => order(`wait${i}`, "client_correction")),
      ...Array.from({ length: 5 }, (_, i) => order(`live${i}`, "production")),
      ...Array.from({ length: 5 }, (_, i) => order(`done${i}`, "completed")),
    ];
    const jobs = homeJobs(orders);

    expect(jobs.needsYou).toHaveLength(5);
    expect(ids(jobs.inProgress)).toEqual(["live0", "live1", "live2"].slice(0, HOME_IN_PROGRESS_LIMIT));
    expect(jobs.inProgressTotal).toBe(5);
    expect(jobs.finished).toHaveLength(HOME_FINISHED_LIMIT);
  });

  it("treats a state it does not know as live, never as finished", () => {
    expect(ids(homeJobs([order("mystery", "on_hold")]).inProgress)).toEqual(["mystery"]);
  });

  it("puts a job on the office counter with the client, not with finished work", () => {
    const jobs = homeJobs([order("counter", "awaiting_collection", { fulfillmentMode: "pickup" })]);
    expect(ids(jobs.needsYou)).toEqual(["counter"]);
    expect(jobs.finished).toHaveLength(0);
  });

  it("files cancelled jobs with finished work, so they cannot hide a live one", () => {
    const jobs = homeJobs([
      order("c1", "cancelled"),
      order("c2", "cancelled"),
      order("c3", "cancelled"),
      order("live", "production"),
    ]);
    expect(ids(jobs.inProgress)).toEqual(["live"]);
    expect(jobs.inProgressTotal).toBe(1);
    expect(ids(jobs.finished)).toEqual(["c1", "c2"]);
  });

  it("keeps the latest finished jobs, whatever order the API sent them in", () => {
    const jobs = homeJobs([
      order("first", "completed", { updatedAt: "2026-08-01T10:00:00+08:00" }),
      order("latest", "completed", { updatedAt: "2026-08-04T10:00:00+08:00" }),
      order("middle", "delivered", { updatedAt: "2026-08-02T10:00:00+08:00" }),
      order("second", "completed", { updatedAt: "2026-08-03T10:00:00+08:00" }),
    ]);
    expect(HOME_FINISHED_LIMIT).toBe(2);
    expect(ids(jobs.finished)).toEqual(["latest", "second"]);
  });

  it("names only the end states as finished", () => {
    expect(["delivered", "completed", "payout_released", "cancelled"].every(isFinishedOrderState)).toBe(true);
    expect(isFinishedOrderState("out_for_delivery")).toBe(false);
    expect(isFinishedOrderState("issue_window_open")).toBe(false);
  });
});

describe("homeNotice", () => {
  const correction = () => order("old-correction", "client_correction", { updatedAt: "2026-11-05T10:00:00+08:00" });
  const expressPay = () =>
    order("express-pay", "awaiting_initial_payment", {
      payments: { initial: { amountMinor: 690, status: "not_submitted" } } as unknown as Order["payments"],
      expressOrder: { status: "accepted", paymentTiming: "after_acceptance", payBy: "2026-12-06T03:40:00+08:00" } as unknown as Order["expressOrder"],
    });

  it("leads with an Express payment on a timer over an older job that needs the client", () => {
    const notice = homeNotice(homeJobs([correction(), expressPay()]));
    expect(notice?.order.id).toBe("express-pay");
    expect(notice?.more).toBe(1);
  });

  it("leads with a delivery that is on its way, and still counts the jobs waiting on the client", () => {
    const notice = homeNotice(homeJobs([correction(), order("on-its-way", "out_for_delivery", { fulfillmentMode: "delivery" })]));
    expect(notice?.order.id).toBe("on-its-way");
    expect(notice?.more).toBe(1);
  });

  it("never leads with a pick-up as if it were a delivery", () => {
    const notice = homeNotice(homeJobs([correction(), order("collect", "rider_assigned", { fulfillmentMode: "pickup" })]));
    expect(notice?.order.id).toBe("old-correction");
    expect(notice?.more).toBe(0);
  });

  // Review of #555 (B3).
  const known = (iso: string) => ({ now: Date.parse(iso), known: true });

  it("drops an Express payment whose time ran out from the lead and the count, on GRIDGO's time", () => {
    const after = known("2026-12-06T03:41:00+08:00");
    const notice = homeNotice(homeJobs([correction(), expressPay(), order("on-its-way", "out_for_delivery", { fulfillmentMode: "delivery" })]), after);
    expect(notice?.order.id).toBe("on-its-way");
    expect(notice?.more).toBe(1);
    // A phone clock GRIDGO has not set never closes the window.
    expect(homeNotice(homeJobs([correction(), expressPay()]), { now: Date.parse("2026-12-06T04:00:00+08:00"), known: false })?.order.id).toBe("express-pay");
    // Before the deadline it still leads.
    expect(homeNotice(homeJobs([correction(), expressPay()]), known("2026-12-06T03:39:00+08:00"))?.order.id).toBe("express-pay");
  });

  it("keeps a delivery on its way first when it also needs the client, and counts it only once", () => {
    const balanceDue = order("on-its-way", "out_for_delivery", {
      fulfillmentMode: "delivery",
      downpaymentPercent: 75,
      balanceMinor: 2500,
      payments: { downpayment: { amountMinor: 7500, status: "confirmed" }, balance: { amountMinor: 2500, status: "not_submitted" } } as unknown as Order["payments"],
    });
    expect(orderNeedsClient(balanceDue)).toBe(true);
    const notice = homeNotice(homeJobs([correction(), balanceDue]));
    expect(notice?.order.id).toBe("on-its-way");
    expect(notice?.more).toBe(1);
  });

  it("counts the jobs beside a card that already holds the slot", () => {
    const jobs = homeJobs([correction(), expressPay()]);
    expect(moreNeedingYou(jobs, undefined, "express-pay")).toBe(1);
    expect(moreNeedingYou(jobs, undefined, "elsewhere")).toBe(2);
    expect(moreNeedingYou(jobs, known("2026-12-06T03:41:00+08:00"), "elsewhere")).toBe(1);
  });

  // Production run 1210N: an older job waiting on the client took the slot as tonight's order moved on.
  it("leads with the newest job waiting on the client, whatever order the API lists them in", () => {
    const tonight = order("tonight", "issue_window_open", { createdAt: "2026-12-10T21:30:00+08:00", updatedAt: "2026-12-10T22:24:00+08:00" });
    const old = order("old-correction", "client_correction", { createdAt: "2026-11-05T10:00:00+08:00", updatedAt: "2026-12-10T22:25:00+08:00" });
    expect(homeNotice(homeJobs([old, tonight]))?.order.id).toBe("tonight");
    expect(homeNotice(homeJobs([tonight, old]))?.order.id).toBe("tonight");
  });

  it("is the first job that needs the client otherwise, and nothing when none does", () => {
    expect(homeNotice(homeJobs([correction(), order("printing", "production")]))?.order.id).toBe("old-correction");
    expect(homeNotice(homeJobs([order("printing", "production")]))).toBeNull();
  });
});
