import type { Order } from "@/lib/api";
import {
  comingLine,
  counterPay,
  keepUntil,
  orderReadyAt,
  pinGroups,
  pinStage,
  printLine,
  progressLine,
  quickMessagesFor,
  quickMessageText,
  readyByLabel,
  stepDetail,
  stepTitle,
  trackerOf,
  trackerProductLine,
  firstPaymentDueAfterRejection,
  trackerOffered,
  usesPickupPin,
} from "@/lib/orderTracker";

// Invented sample data: 2:40 PM Davao is 06:40Z.
const tracker = {
  version: 1,
  status: "printing",
  readyBy: "2026-11-27T07:30:00.000Z",
  steps: [
    { key: "sent", status: "done", at: "2026-11-27T06:40:00.000Z" },
    { key: "accepted", status: "done", at: "2026-11-27T06:41:00.000Z", byFirstName: "Joan" },
    {
      key: "printing",
      status: "current",
      at: "2026-11-27T06:50:00.000Z",
      byFirstName: "Antonette",
      progress: { done: 60, total: 100, unit: "pages" },
    },
    { key: "ready", status: "upcoming", at: null, expectedAt: "2026-11-27T07:30:00.000Z", byFirstName: null },
    { key: "picked_up", status: "upcoming", at: null },
  ],
  pickup: { handover: "on_my_way_pin", onMyWayAvailable: false, onMyWayAt: null, walkMinutes: null },
  quickMessages: [
    { code: "staple", text: "Can you staple it?" },
    { code: "there_in_10", text: "I'll be there in 10 mins" },
    { code: "keep_until", text: "Please keep it until {time}", needsTime: true },
  ],
  ratingDue: false,
};

function express(extra: Record<string, unknown> = {}) {
  return {
    status: "printing",
    pickupHandover: "on_my_way_pin",
    printSettings: [{ fileId: "f1", pages: { printed: 12 }, copies: 1, colour: "bw", paper: "a4", sides: "one", layout: "fit", note: "", acceptedWarnings: [] }],
    money: { totalMinor: 4350, printedPages: 12 },
    ...extra,
  } as unknown as Order["expressOrder"];
}

describe("trackerOf", () => {
  it("reads GRIDGO's tracker and drops what it cannot read", () => {
    const read = trackerOf({ tracker: { ...tracker, steps: [...tracker.steps, { key: "teleported" }] } });
    expect(read?.steps.map((step) => step.key)).toEqual(["sent", "accepted", "printing", "ready", "picked_up"]);
    expect(read?.steps[2].progress).toEqual({ done: 60, total: 100, unit: "pages" });
    expect(read?.pickup?.handover).toBe("on_my_way_pin");
    expect(read?.quickMessages[2]).toEqual({ code: "keep_until", text: "Please keep it until {time}", needsTime: true });
  });

  it("is null for an older GRIDGO that sends none", () => {
    expect(trackerOf({})).toBeNull();
    expect(trackerOf({ tracker: { steps: [] } })).toBeNull();
    expect(trackerOf(null)).toBeNull();
  });

  it("refuses a progress count that does not add up", () => {
    const read = trackerOf({
      tracker: { steps: [{ key: "printing", status: "current", progress: { done: 5, total: 3 } }] },
    });
    expect(read?.steps[0].progress).toBeNull();
  });
});

describe("step words", () => {
  const steps = trackerOf({ tracker })!.steps;

  it("names the Express shop on Sent and keeps GRIDGO the counter elsewhere", () => {
    expect(stepTitle(steps[0], { delivery: false, shop: "Sample Print Hub" })).toBe("Sent to Sample Print Hub");
    expect(stepTitle(steps[0], { delivery: false, shop: null })).toBe("Sent to the printer");
    expect(stepTitle(steps[3], { delivery: false, shop: null })).toBe("Ready for pickup");
    expect(stepTitle(steps[3], { delivery: true, shop: null })).toBe("Ready for the rider");
  });

  it("says who did each step and when, in Davao time", () => {
    expect(stepDetail(steps[0])).toBe("2:40 PM");
    expect(stepDetail(steps[1])).toBe("2:41 PM · by Joan");
    expect(stepDetail(steps[2])).toBe("Started 2:50 PM · Antonette");
    expect(stepDetail(steps[3])).toBe("about 3:30 PM");
    expect(stepDetail(steps[4], { pin: true })).toBe("Show your PIN at the counter");
    expect(stepDetail(steps[4], { pin: false })).toBeNull();
    expect(progressLine(steps[2].progress!)).toBe("60 of 100 pages");
  });

  it("gives the ready time, with the day when it is not today", () => {
    const now = Date.parse("2026-11-27T06:55:00.000Z");
    expect(readyByLabel("2026-11-27T07:30:00.000Z", now)).toBe("3:30 PM");
    expect(readyByLabel("2026-11-28T07:30:00.000Z", now)).toBe("Sat, Nov 28, 3:30 PM");
  });

  it("reads the live tracker ready time ahead of promiseBy, falling back to promiseBy", () => {
    expect(orderReadyAt({ promiseBy: "2026-11-27T08:00:00.000Z", tracker })).toBe("2026-11-27T07:30:00.000Z");
    expect(orderReadyAt({ promiseBy: "2026-11-27T08:00:00.000Z" })).toBe("2026-11-27T08:00:00.000Z");
    expect(orderReadyAt({ promiseBy: null })).toBeNull();
  });
});

describe("the pickup PIN flow", () => {
  it("is used only by an Express pickup GRIDGO put on it", () => {
    expect(usesPickupPin({ fulfillmentMode: "pickup", expressOrder: express() })).toBe(true);
    expect(usesPickupPin({ fulfillmentMode: "pickup", expressOrder: express({ pickupHandover: "counter_code" }) })).toBe(false);
    expect(usesPickupPin({ fulfillmentMode: "delivery", expressOrder: express() })).toBe(false);
    // An order from before the opt-in keeps the counter code.
    expect(usesPickupPin({ fulfillmentMode: "pickup", expressOrder: express({ pickupHandover: undefined }) })).toBe(false);
  });

  it("moves from received to ready to on my way, then leaves the screens", () => {
    const at = (extra: Record<string, unknown>) => pinStage({ fulfillmentMode: "pickup", expressOrder: express(extra) });
    expect(at({ status: "accepted" })).toBe("received");
    expect(at({ status: "printing" })).toBe("received");
    expect(at({ status: "ready" })).toBe("ready");
    expect(at({ status: "ready", onMyWay: { at: "2026-11-27T07:31:00.000Z", walkMinutes: 6 } })).toBe("on_my_way");
    expect(at({ status: "picked_up" })).toBe("other");
  });

  it("shows the PIN as two groups of three and keeps leading zeroes", () => {
    expect(pinGroups("048291")).toEqual([["0", "4", "8"], ["2", "9", "1"]]);
    expect(pinGroups(null)).toBeNull();
    expect(pinGroups("12345")).toBeNull();
  });

  it("tells the client the shop knows", () => {
    expect(comingLine("Sample Print Hub", 6)).toBe("Sample Print Hub knows you're coming · ~6 min walk");
    expect(comingLine("Sample Print Hub", null)).toBe("Sample Print Hub knows you're coming");
  });

  it("says cash at the counter, and Paid only once GRIDGO confirmed it", () => {
    const cash = counterPay({ totalMinor: 4350, expressOrder: express({ payment: { method: "cash_at_pickup", status: "pending_confirmation" } }), payments: {} } as never);
    expect(cash).toMatchObject({ label: "Pay at the counter", value: "₱43.50 cash", summary: "Cash at pickup", cash: true });
    const sent = counterPay({ totalMinor: 4350, expressOrder: express({ payment: { method: "qr_ph", status: "pending_confirmation" } }), payments: { initial: { status: "pending_confirmation" } } } as never);
    expect(sent.label).toBe("Payment sent · GRIDGO is checking");
    const paid = counterPay({ totalMinor: 4350, expressOrder: express({ payment: { method: "qr_ph", status: "confirmed" } }), payments: { initial: { status: "confirmed" } } } as never);
    expect(paid).toMatchObject({ label: "Paid", value: "₱43.50", summary: "Paid", cash: false });
  });

  // Review of #555 (B1): Pay is done only when GRIDGO confirmed the money or nothing is due.
  it("marks Pay done only for confirmed money or nothing due", () => {
    const order = (method: string, status: string, totalMinor = 4350) =>
      ({ totalMinor, expressOrder: express({ payment: { method, status }, money: { totalMinor } }), payments: { initial: { status } } }) as never;
    expect(counterPay(order("qr_ph", "confirmed")).paid).toBe(true);
    expect(counterPay(order("qr_ph", "pending_confirmation")).paid).toBe(false);
    expect(counterPay(order("qr_ph", "rejected")).paid).toBe(false);
    expect(counterPay(order("cash_at_pickup", "pending_confirmation")).paid).toBe(false);
    expect(counterPay(order("qr_ph", "not_submitted", 0))).toMatchObject({ paid: true, label: "Nothing to pay", summary: "Nothing to pay" });
  });

  it("uses the per-page colour setting and paper on a placed Express order", () => {
    const settings = [
      { paper: "a4", colour: "colour", colourMode: "choose", colourPages: "3", printVersion: 2, productType: "documents" },
      { paper: "short", colour: "colour", colourMode: "auto", printVersion: 2, productType: "documents" },
    ];
    expect(printLine({ expressOrder: express({ printSettings: settings, money: { printedPages: 3 } }) }))
      .toBe("3 pages · Mixed paper · Colour by page");
    const plan = { paper: "24x36", colour: "blue", planType: "blue_paper", printVersion: 2, productType: "plans" };
    expect(printLine({ expressOrder: express({ printSettings: [plan], money: { printedPages: 1 } }) }))
      .toBe("1 page · 24×36 in · Blue paper");
  });

  it("writes the print the way the report does", () => {
    expect(printLine({ expressOrder: express() })).toBe("12 pages · A4 · B&W");
    expect(
      trackerProductLine({ expressOrder: express(), title: "Document printing", size: "", quantity: 1 }, { name: "Sample Print Hub", distanceMeters: 352 }),
    ).toBe("12 pages · A4 · B&W · Sample Print Hub · 350 m");
    expect(trackerProductLine({ expressOrder: null, title: "Flyers", size: "A4", quantity: 100 } as never, null)).toBe("Flyers · A4 · 100 pcs");
  });

  it("offers only the report's quick messages for where the client stands", () => {
    const read = trackerOf({ tracker });
    expect(quickMessagesFor(read, "ready").map((entry) => entry.code)).toEqual(["there_in_10", "keep_until"]);
    expect(quickMessagesFor(read, "on_my_way")).toEqual([]);
    expect(quickMessagesFor(read, "received")).toEqual([]);
  });

  it("asks the shop to keep it until the first full hour at least an hour away", () => {
    // 3:40 PM Davao.
    const now = Date.parse("2026-11-27T07:40:00.000Z");
    expect(keepUntil(now)).toEqual({ label: "5 PM", time: "17:00" });
    expect(keepUntil(Date.parse("2026-11-27T08:00:00.000Z"))).toEqual({ label: "5 PM", time: "17:00" });
    expect(keepUntil(Date.parse("2026-11-27T03:30:00.000Z"))).toEqual({ label: "1 PM", time: "13:00" });
    const message = { code: "keep_until", text: "Please keep it until {time}", needsTime: true };
    expect(quickMessageText(message, now)).toBe("Please keep it until 5 PM");
  });
});

it("puts the day on a ready time that is not today", () => {
  const ready = trackerOf({ tracker })!.steps[3];
  expect(stepDetail(ready, { pin: false, now: Date.parse("2026-11-27T06:55:00.000Z") })).toBe("about 3:30 PM");
  expect(stepDetail(ready, { pin: false, now: Date.parse("2026-11-26T06:55:00.000Z") })).toBe("about Fri, Nov 27, 3:30 PM");
});

describe("trackerOffered (prodqa 1206)", () => {
  const live = trackerOf({ tracker })!;
  it("offers Track order while the job moves", () => {
    expect(trackerOffered(live, { paused: false, paymentUnderReview: null })).toBe(true);
  });
  it("holds it back while the first payment is still being checked: nothing has started", () => {
    expect(trackerOffered(live, { paused: false, paymentUnderReview: "downpayment" })).toBe(false);
    expect(trackerOffered(live, { paused: false, paymentUnderReview: "balance" })).toBe(true);
  });
  it("holds it back while the first payment is due again after a rejection (dev run, 6 Dec)", () => {
    const pay = (initial: { status: string; rejectedAt?: string; rejectionReason?: string }) => ({
      state: "awaiting_initial_payment",
      payments: { initial: { amountMinor: 16150, method: "qr_manual", reference: null, submittedAt: null, confirmedAt: null, ...initial } },
    });
    // Operations' rejection restores not_submitted and records why (gridgo-api).
    const rejected = pay({ status: "not_submitted", rejectedAt: "2026-12-06T05:00:00.000Z", rejectionReason: "No match" });
    expect(firstPaymentDueAfterRejection(rejected)).toBe(true);
    expect(firstPaymentDueAfterRejection(pay({ status: "rejected" }))).toBe(true);
    expect(trackerOffered(live, { paused: false, paymentUnderReview: null, firstPaymentRejected: true })).toBe(false);
  });
  it("keeps it on a first-time unpaid order: the shop has accepted and nothing was refused", () => {
    const firstTime = {
      state: "awaiting_initial_payment",
      payments: { initial: { amountMinor: 16150, method: "qr_manual", status: "not_submitted", reference: null, submittedAt: null, confirmedAt: null } },
    };
    expect(firstPaymentDueAfterRejection(firstTime)).toBe(false);
    expect(trackerOffered(live, { paused: false, paymentUnderReview: null, firstPaymentRejected: false })).toBe(true);
  });
  it("holds it back on a paused or finished job", () => {
    expect(trackerOffered(live, { paused: true, paymentUnderReview: null })).toBe(false);
    expect(trackerOffered({ ...live, status: "delivered" }, { paused: false, paymentUnderReview: null })).toBe(false);
    expect(trackerOffered(null, { paused: false, paymentUnderReview: null })).toBe(false);
  });
});
