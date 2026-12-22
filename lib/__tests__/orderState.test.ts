import type { Order } from "@/lib/api";
import { FILE_CHECK_AFTER_PAYMENT } from "@/lib/checkout";
import {
  collectsAtOffice,
  collectsAtShop,
  formatPriceRange,
  getOrderStateMeta,
  isAwaitingCollectionState,
  isClientCorrectionState,
  isProofApprovalState,
  isTrackingState,
  latestNoteForState,
  orderNeedsClient,
  orderNextAction,
  orderStateMeta,
  orderTotalMinor,
  orderWaitingOn,
} from "@/lib/orderState";

/** An order in one state, with whatever money and payment shape a case needs. */
function order(overrides: Partial<Order> = {}): Order {
  return {
    id: "ord_1",
    clientId: "user_client",
    supplierId: null,
    riderId: null,
    state: "submitted",
    productId: "prod_tarpaulin",
    title: "Grand opening tarpaulin",
    quantity: 1,
    size: "3x6 ft",
    material: "13oz tarpaulin",
    deadline: null,
    address: "JP Laurel Ave, Davao City",
    zone: "davao_central",
    subtotalMinor: null,
    deliveryFeeMinor: null,
    totalMinor: null,
    downpaymentMinor: null,
    balanceMinor: null,
    paymentMethod: null,
    paymentStatus: "unpaid",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-08-10T10:00:00.000Z",
    updatedAt: "2026-08-10T10:00:00.000Z",
    timeline: [],
    ...overrides,
  };
}

/** The captain's worked example: ₱1,000 supplier price → ₱1,125 to the client. */
function pricedOrder(overrides: Partial<Order> = {}): Order {
  return order({
    supplierId: "user_supplier",
    subtotalMinor: 110000,
    deliveryFeeMinor: 2500,
    totalMinor: 112500,
    downpaymentMinor: 84375,
    balanceMinor: 28125,
    paymentMethod: "qr_manual",
    payments: {
      downpayment: {
        amountMinor: 84375,
        method: "qr_manual",
        status: "not_submitted",
        reference: null,
        submittedAt: null,
        confirmedAt: null,
      },
      balance: {
        amountMinor: 28125,
        method: "qr_manual",
        status: "not_submitted",
        reference: null,
        submittedAt: null,
        confirmedAt: null,
      },
    },
    ...overrides,
  });
}

function withPayments(
  base: Order,
  downpayment: string,
  balance: string,
): Order {
  return {
    ...base,
    payments: {
      downpayment: { ...base.payments!.downpayment!, status: downpayment },
      balance: { ...base.payments!.balance!, status: balance },
    },
  };
}

describe("getOrderStateMeta", () => {
  it("returns icon + label + tone for known states", () => {
    const meta = getOrderStateMeta("proof_approval");
    expect(meta.label).toBe("Proof approval");
    expect(meta.tone).toBe("warning");
    expect(meta.icon).toBe("square-pen");
  });

  it("names every v2 state in plain language", () => {
    for (const state of [
      "draft",
      "submitted",
      "needs_qa",
      "client_correction",
      "proof_approval",
      "approved_for_matching",
      "supplier_assigned",
      "awaiting_downpayment",
      "downpayment_review",
      "payment_authorized",
      "production",
      "supplier_self_qc",
      "ready_for_dispatch",
      "rider_assigned",
      "picked_up",
      "out_for_delivery",
      "delivered",
      "issue_window_open",
      "completed",
      "payout_released",
    ]) {
      const meta = getOrderStateMeta(state);
      expect(meta.label).not.toBe("In progress");
      expect(meta.label).not.toMatch(/_/);
    }
  });

  it("never surfaces snake_case for unknown states", () => {
    // Including the retired supplier-proof states, if a migrated record ever
    // still carries one.
    for (const state of ["custom_hold", "supplier_proof_review", "awaiting_payment"]) {
      const meta = getOrderStateMeta(state);
      expect(meta.label).toBe("In progress");
      expect(meta.label).not.toMatch(/_/);
    }
  });
});

describe("order state predicates", () => {
  it("flags tracking states", () => {
    expect(isTrackingState("out_for_delivery")).toBe(true);
    expect(isTrackingState("submitted")).toBe(false);
  });

  it("keeps the one proof decision the client still owns", () => {
    expect(isProofApprovalState("proof_approval")).toBe(true);
    // The supplier print proof loop was removed from the platform.
    expect(isProofApprovalState("supplier_proof_review")).toBe(false);
    expect(isClientCorrectionState("client_correction")).toBe(true);
  });

});

describe("orderNextAction", () => {
  it("names what the client does next, in their words", () => {
    expect(orderNextAction(order({ state: "client_correction" }))?.title).toBe(
      "Replace the artwork",
    );
    expect(
      orderNextAction(pricedOrder({ state: "awaiting_downpayment" }))?.title,
    ).toBe("Pay the 75% downpayment");
  });

  it("tells a proof the client turned down from a file Operations turned down", () => {
    const at = "2026-12-22T17:59:00Z";
    const via = (...states: string[]) => order({ state: "client_correction", timeline: states.map((state) => ({ at, state })) as never });
    const asked = orderNextAction(via("needs_qa", "proof_approval", "client_correction", "client_correction"));
    expect(asked?.title).toBe("Send your artwork again");
    expect(asked?.body).toMatch(/You asked for a change to your proof/);
    expect(orderNextAction(via("proof_approval", "client_correction", "needs_qa", "client_correction"))?.title).toBe("Replace the artwork");
  });

  it("asks for the downpayment with the real figures on it", () => {
    const body = orderNextAction(pricedOrder({ state: "awaiting_downpayment" }))?.body ?? "";
    expect(body).toContain("₱843.75");
    expect(body).toContain("₱1,125.00");
    // The supplier's own price and GRIDGO's margin are never in it.
    expect(body).not.toContain("₱1,000");
    expect(body).not.toContain("₱100.00");
  });

  it("asks for the balance once the job is on the press, not at the door", () => {
    const confirmed = (state: string) =>
      withPayments(pricedOrder({ state }), "confirmed", "not_submitted");

    // A rider must never be sent to a door that has not paid, so the ask comes
    // early enough to clear before the job is ever packed.
    expect(orderNextAction(confirmed("payment_authorized"))).toBeNull();
    expect(orderNextAction(confirmed("production"))?.title).toBe("Pay the remaining 25%");
    expect(orderNextAction(confirmed("ready_for_dispatch"))?.title).toBe(
      "Pay the remaining 25%",
    );
    expect(orderNextAction(confirmed("out_for_delivery"))?.title).toBe(
      "Pay the remaining 25%",
    );
  });

  /**
   * Home's docket draws a mark from the action, and the action is not the
   * state. The balance is asked for from `ready_for_dispatch` onward, whose
   * own chip is an info-blue clock — and a blue clock over "Pay the remaining
   * 25%" tells a client to wait for the very thing waiting on them.
   */
  it("cues money as attention even from a state that reads as informational", () => {
    const owing = withPayments(
      pricedOrder({ state: "ready_for_dispatch" }),
      "confirmed",
      "not_submitted",
    );

    expect(getOrderStateMeta("ready_for_dispatch").tone).toBe("info");
    expect(orderNextAction(owing)?.tone).toBe("warning");
    expect(orderNextAction(owing)?.icon).toBe("wallet");
  });

  it("cues a finished job as done and a returned one as attention", () => {
    const counter = withPayments(
      pricedOrder({ state: "awaiting_collection", fulfillmentMode: "pickup" }),
      "confirmed",
      "confirmed",
    );
    expect(orderNextAction(counter)?.tone).toBe("success");
    expect(orderNextAction(counter)?.icon).toBe("package-check");

    const back = orderNextAction(order({ state: "client_correction" }));
    expect(back?.tone).toBe("warning");
    expect(back?.icon).toBe("upload");
  });

  it("never asks for the balance before the downpayment has cleared", () => {
    const pending = withPayments(
      pricedOrder({ state: "ready_for_dispatch" }),
      "pending_confirmation",
      "not_submitted",
    );
    expect(orderNextAction(pending)).toBeNull();
  });

  it("asks for nothing while a payment is being checked", () => {
    const submitted = withPayments(
      pricedOrder({ state: "downpayment_review" }),
      "pending_confirmation",
      "not_submitted",
    );
    expect(orderNextAction(submitted)).toBeNull();
    expect(orderWaitingOn(submitted)).toMatch(/checking your downpayment/i);
  });

  it("says a correction keeps the same job rather than starting a new one", () => {
    expect(orderNextAction(order({ state: "client_correction" }))?.body).toMatch(
      /stay as they are/i,
    );
  });

  it("is null where the job is with someone else and nothing is owed", () => {
    const settled = withPayments(
      pricedOrder({ state: "production" }),
      "confirmed",
      "confirmed",
    );
    expect(orderNextAction(settled)).toBeNull();
    expect(orderWaitingOn(settled)).toMatch(/press/i);
  });

  it("never leaks a state string into the copy", () => {
    const cases = [
      order({ state: "client_correction" }),
      order({ state: "proof_approval" }),
      pricedOrder({ state: "awaiting_downpayment" }),
      withPayments(pricedOrder({ state: "ready_for_dispatch" }), "confirmed", "not_submitted"),
      order({ state: "issue_window_open" }),
    ];
    for (const candidate of cases) {
      expect(orderNextAction(candidate)?.body).not.toMatch(/[a-z]+_[a-z]+/);
      expect(orderNextAction(candidate)?.title).not.toMatch(/[a-z]+_[a-z]+/);
    }
  });
});

describe("latestNoteForState", () => {
  const timeline = [
    { at: "1", state: "client_correction", note: "Bleed is missing on all four edges" },
    { at: "2", state: "submitted", note: "Corrected artwork sent" },
    { at: "3", state: "client_correction", note: "Brand red is out of gamut" },
    { at: "4", state: "needs_qa", note: "" },
  ];

  it("takes the most recent reason, not the first", () => {
    expect(latestNoteForState(timeline, "client_correction")).toBe(
      "Brand red is out of gamut",
    );
  });

  it("returns null when the note was left blank", () => {
    expect(latestNoteForState(timeline, "needs_qa")).toBeNull();
    expect(latestNoteForState(timeline, "production")).toBeNull();
  });

  it("does not throw when the order carried no history", () => {
    expect(latestNoteForState(undefined, "client_correction")).toBeNull();
    expect(latestNoteForState(null, "client_correction")).toBeNull();
  });
});

describe("orderTotalMinor", () => {
  it("is the total the server sent — the captain's ₱1,125", () => {
    expect(orderTotalMinor(pricedOrder())).toBe(112500);
  });

  it("falls back to subtotal plus delivery when the total is missing", () => {
    expect(orderTotalMinor(pricedOrder({ totalMinor: null }))).toBe(112500);
  });

  it("is null before a supplier has accepted, never zero", () => {
    expect(orderTotalMinor(order())).toBeNull();
  });

  it("follows an applied delivery-pin change, not the checkout total", () => {
    expect(orderTotalMinor(pricedOrder({ effectiveTotalMinor: 106500 }))).toBe(106500);
  });
});

describe("formatPriceRange", () => {
  it("reads as one figure when both ends agree", () => {
    expect(formatPriceRange(148500, 148500)).toBe("₱1,485.00");
  });

  it("reads as a range when they do not", () => {
    expect(formatPriceRange(49500, 55000)).toBe("₱495.00 – ₱550.00");
  });
});

describe("orderNeedsClient", () => {
  it("is true exactly for the states that carry a client action", () => {
    expect(orderNeedsClient(order({ state: "client_correction" }))).toBe(true);
    expect(orderNeedsClient(order({ state: "proof_approval" }))).toBe(true);
    expect(orderNeedsClient(order({ state: "issue_window_open" }))).toBe(true);
    expect(orderNeedsClient(pricedOrder({ state: "awaiting_downpayment" }))).toBe(true);
    expect(
      orderNeedsClient(
        withPayments(pricedOrder({ state: "ready_for_dispatch" }), "confirmed", "not_submitted"),
      ),
    ).toBe(true);
  });

  it("is false while the job is with GRIDGO, a supplier or a rider", () => {
    for (const state of [
      "submitted",
      "needs_qa",
      "approved_for_matching",
      "supplier_assigned",
      "downpayment_review",
      "production",
      "completed",
    ]) {
      expect(orderNeedsClient(order({ state }))).toBe(false);
    }
  });

  it("is false for a state this app has never heard of", () => {
    expect(orderNeedsClient(order({ state: "some_new_state" }))).toBe(false);
  });
});

/**
 * A client who is collecting is not being delivered to.
 *
 * A rider does carry the job, but only between two of GRIDGO's own places — the
 * shop that printed it and the office counter. Told it is "out for delivery",
 * a client waits at home for something sitting on our shelf.
 */
describe("a collected order speaks its own language", () => {
  const collecting = (state: string) => order({ state, fulfillmentMode: "pickup" });
  const collectingPriced = (state: string) =>
    pricedOrder({ state, fulfillmentMode: "pickup" });

  it("never says delivery to somebody coming to fetch it", () => {
    for (const state of ["rider_assigned", "picked_up", "out_for_delivery"]) {
      expect(getOrderStateMeta(state, "pickup").label).not.toMatch(/deliver/i);
      expect(orderWaitingOn(collecting(state))).not.toMatch(/out for delivery/i);
    }
    // And a delivery is untouched by any of it.
    expect(getOrderStateMeta("out_for_delivery").label).toBe("Out for delivery");
  });

  it("names the office as the destination", () => {
    expect(getOrderStateMeta("picked_up", "pickup").label).toMatch(/GRIDGO Office/);
    expect(getOrderStateMeta("awaiting_collection", "pickup").label).toBe("Ready for pickup");
    expect(getOrderStateMeta("delivered", "pickup").label).toBe("Collected");
  });

  it("waiting on the counter is something the client must act on", () => {
    expect(isAwaitingCollectionState("awaiting_collection")).toBe(true);
    expect(collectsAtOffice(collecting("awaiting_collection"))).toBe(true);
    expect(collectsAtOffice(order({ state: "out_for_delivery" }))).toBe(false);

    const ready = withPayments(
      collectingPriced("awaiting_collection"),
      "confirmed",
      "confirmed",
    );
    expect(orderNextAction(ready)?.title).toBe("Collect at GRIDGO Office");
    expect(orderNeedsClient(ready)).toBe(true);
  });

  it("asks for the balance before the walk, not after it", () => {
    const owing = withPayments(
      collectingPriced("awaiting_collection"),
      "confirmed",
      "not_submitted",
    );
    // The money comes first: a client who travels for a package we will not
    // release has made the trip for nothing.
    expect(orderNextAction(owing)?.title).toBe("Pay the remaining 25%");
    expect(orderNextAction(owing)?.body).toMatch(/counter/i);
  });
});

describe("an order paid in full up front", () => {
  /** New orders: 100% up front, the balance `not_required`. */
  function fullOrder(state: string, initial: string, patch: Partial<Order> = {}): Order {
    return pricedOrder({
      state,
      downpaymentPercent: 100,
      downpaymentMinor: 112500,
      balanceMinor: 0,
      payments: {
        initial: {
          amountMinor: 112500,
          method: "qr_manual",
          status: initial,
          reference: initial === "not_submitted" ? null : "GCASH-FULL1",
          submittedAt: null,
          confirmedAt: null,
        },
        final_online: {
          amountMinor: 0,
          method: "qr_manual",
          status: "not_required",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
        },
      },
      ...patch,
    });
  }

  it("asks for one payment, in full", () => {
    const action = orderNextAction(fullOrder("awaiting_initial_payment", "not_submitted"));
    expect(action?.title).toBe("Pay in full");
    expect(action?.body).toMatch(/in full by QR/);
    expect(action?.body).not.toMatch(/downpayment|balance|%/i);
  });

  it("never puts a balance on Home's docket, in any state", () => {
    for (const state of [
      "production",
      "supplier_self_qc",
      "ready_for_dispatch",
      "out_for_delivery",
      "awaiting_collection",
    ]) {
      const full = fullOrder(state, "confirmed");
      expect(orderNextAction(full)?.title ?? "").not.toMatch(/pay|balance|remaining/i);
      expect(orderNextAction({ ...full, fulfillmentMode: "pickup" })?.title ?? "").not.toMatch(
        /pay|balance|remaining/i,
      );
    }
  });

  it("names its payment states without a downpayment", () => {
    expect(orderStateMeta(fullOrder("awaiting_initial_payment", "not_submitted")).label).toBe(
      "Payment due",
    );
    expect(orderStateMeta(fullOrder("awaiting_downpayment", "not_submitted")).label).toBe("Payment due");
    expect(orderStateMeta(fullOrder("payment_authorized", "confirmed")).label).toBe("Payment confirmed");
    expect(getOrderStateMeta("payment_authorized", null, true).label).toBe("Payment confirmed");
    // Everything that is not about money reads the same on both plans.
    expect(orderStateMeta(fullOrder("production", "confirmed")).label).toBe("In production");
  });

  it("waits on its one payment in words that promise no balance", () => {
    expect(orderWaitingOn(fullOrder("initial_payment_review", "pending_confirmation"))).toMatch(
      /^We are checking your payment\./,
    );
    expect(orderWaitingOn(fullOrder("payment_authorized", "confirmed"))).toBe(
      "Your payment is confirmed. Your supplier starts production next.",
    );
  });

  it("reads a cancelled group as cancelled while the shared payment is still being checked", () => {
    // A multi-shop basket shares one payment: its siblings keep it under review.
    const group = fullOrder("cancelled", "pending_confirmation", { groupLabel: "Group B" });
    expect(orderWaitingOn(group)).toBe(
      "This part of your order was cancelled. Its share is refunded on its own; the rest of the order carries on.",
    );
    expect(orderWaitingOn(group)).not.toMatch(/checking/i);
    expect(orderWaitingOn(fullOrder("cancelled", "pending_confirmation"))).toBe("This job was cancelled.");
  });

  it("leaves a legacy order's words alone", () => {
    expect(orderStateMeta(withPayments(pricedOrder({ state: "payment_authorized" }), "confirmed", "not_submitted")).label).toBe(
      "Downpayment confirmed",
    );
    expect(orderNextAction(pricedOrder({ state: "awaiting_downpayment" }))?.title).toBe(
      "Pay the 75% downpayment",
    );
  });
});

describe("waiting on the file check (gridgo-api#122)", () => {
  it("says the file is with GRIDGO before the shop starts", () => {
    const order = { state: "needs_qa", fileCheck: { status: "pending" }, payments: {} } as unknown as Order;
    expect(orderWaitingOn(order)).toBe(FILE_CHECK_AFTER_PAYMENT);
  });

  it("keeps the usual words for an order with no file check on it", () => {
    const order = { state: "needs_qa", payments: {} } as unknown as Order;
    expect(orderWaitingOn(order)).toMatch(/Operations is checking your artwork/);
  });
});

describe("an Express pick-up the client collects at the shop (prodqa 1206)", () => {
  const expressPickup = (state: string) =>
    order({ state, fulfillmentMode: "pickup", expressOrder: { status: "ready" } as unknown as Order["expressOrder"] });

  it("reads Ready for pickup, never Ready for dispatch, once the shop has it ready", () => {
    expect(orderStateMeta(expressPickup("ready_for_dispatch"))).toEqual({ label: "Ready for pickup", tone: "success", icon: "circle-check" });
  });

  it("leaves a delivery's chip alone", () => {
    expect(orderStateMeta({ ...expressPickup("ready_for_dispatch"), fulfillmentMode: "delivery" }).label).toBe("Ready for dispatch");
  });
});

describe("waiting after an agreed price", () => {
  const agreed = pricedOrder({ state: "supplier_assigned", scheduling: { source: "agreement", status: "secured" } });
  const paid = withPayments(agreed, "confirmed", "not_required");
  const message = "Your payment is confirmed. The shop starts your job next.";

  it.each(["supplier_assigned", "payment_authorized"])("keeps the price settled at %s", state => {
    expect(orderWaitingOn({ ...paid, state }, true)).toBe(message);
  });

  it("asks for cash at delivery while it is due, whatever the order flow switch says", () => {
    const cash = pricedOrder({ ...agreed, state: "payment_authorized", fulfillmentMode: "delivery",
      cash: { method: "cash", status: "due", version: 1 } });
    const ready = { label: "Ready for production", tone: "info", icon: "clock" };
    const line = "The shop starts your job next. Pay the rider in cash.";
    for (const order of [cash, { ...cash, scheduling: null }, { ...cash, downpaymentPercent: 100, balanceMinor: 0 }]) {
      for (const enabled of [true, false]) {
        expect(orderStateMeta(order)).toEqual(ready);
        expect(orderWaitingOn(order, enabled)).toBe(line);
      }
    }
    expect(orderWaitingOn({ ...cash, fulfillmentMode: "pickup" }, true)).not.toContain("Pay the rider");
    expect(orderWaitingOn({ ...cash, refundHold: true })).toMatch(/paused while Operations reviews/);
  });

  it.each(["collected", "online_repayment_required", "no_show_repaid", "cancelled", "work_stopped"])(
    "does not ask for cash once its status is %s", status => {
      const cash = pricedOrder({ ...agreed, state: "payment_authorized", fulfillmentMode: "delivery",
        cash: { method: "cash", status, version: 2 } });
      expect(orderWaitingOn(cash, true)).not.toContain("Pay the rider");
      expect(orderWaitingOn(cash, false)).not.toContain("Pay the rider");
    });

  it("keeps the old flow, ordinary matches and unconfirmed payments distinct", () => {
    // Paid means priced: the shop only checks the work, and "starts next" waits for the agreed flow.
    const checking = "Your payment is confirmed. The shop is checking the job before it starts.";
    expect(orderWaitingOn(paid)).toBe(checking);
    expect(orderWaitingOn({ ...paid, scheduling: null }, true)).toBe(checking);
    expect(orderWaitingOn(withPayments(pricedOrder({ state: "supplier_assigned" }), "confirmed", "not_submitted")))
      .toBe("Your downpayment is confirmed. The shop is checking the job before it starts.");
    // Cash is priced too, with no payment to call confirmed.
    expect(orderWaitingOn(pricedOrder({ state: "supplier_assigned", cash: { method: "cash", status: "due", version: 1 } })))
      .toBe("The shop is checking the job before it starts.");
    // No total yet, or an Express price still being asked for: the shop does set it.
    expect(orderWaitingOn(order({ state: "supplier_assigned" }))).toContain("set the price");
    const express = (over: object) => ({ ...paid, expressOrder: over as Order["expressOrder"] });
    expect(orderWaitingOn(express({ askPrice: true }))).toContain("set the price");
    expect(orderWaitingOn(express({ priceDiscussion: { status: "discussing" } }))).toContain("set the price");
    expect(orderWaitingOn(express({ askPrice: true, priceDiscussion: { status: "agreed" } }))).toBe(checking);
    expect(orderWaitingOn(withPayments(agreed, "pending_confirmation", "not_required"), true)).toContain("checking your payment");
    expect(orderWaitingOn(withPayments(agreed, "not_submitted", "not_required"), true)).not.toBe(message);
    expect(orderWaitingOn(withPayments(agreed, "confirmed", "not_submitted"), true)).not.toBe(message);
  });
});

describe("payment_authorized alone never proves a payment", () => {
  const CONFIRMED = /payment (is )?confirmed/i;
  const express = (status: string, patch: Partial<Order> = {}, payment: object = {}, initial: object = {}) => {
    const base = withPayments(pricedOrder({ state: "payment_authorized", fulfillmentMode: "pickup" }), status, "not_required");
    return {
      ...base, payments: { ...base.payments, downpayment: { ...base.payments!.downpayment!, ...initial } },
      expressOrder: { status: "accepted", payment: { method: "qr_ph", status, release: null, review: null, options: null, ...payment } },
      ...patch,
    } as unknown as Order;
  };

  it("says Express cash is paid at the shop counter, never to a rider", () => {
    const order = express("not_submitted", { paymentStatus: "cash_due" }, { method: "cash_at_pickup" });
    expect(orderStateMeta(order).label).toBe("Ready for production");
    expect(orderWaitingOn(order)).toBe("The shop starts your job next. Cash at pickup: pay at the shop counter.");
  });

  it("says an Express QR receipt is being checked until Operations confirms it", () => {
    const order = express("pending_confirmation", { paymentStatus: "initial_payment_pending" });
    expect(orderStateMeta(order)).toEqual({ label: "Checking your payment", tone: "info", icon: "clock" });
    expect(orderWaitingOn(order)).toMatch(/^We are checking your payment\./);
    // A client who chose cash and then sent a QR receipt is being checked too.
    expect(orderStateMeta(express("pending_confirmation", {}, { method: "cash_at_pickup" })).label).toBe("Checking your payment");
  });

  it("never reads a rejected receipt as confirmed", () => {
    const at = "2026-12-18T01:00:00Z";
    const order = express("not_submitted", { paymentStatus: "unpaid" },
      { release: { method: "qr_ph", kind: "receipt_under_limit", at, receiptRejected: { at } } }, { rejectedAt: at });
    expect(orderStateMeta(order)).toEqual({ label: "Payment not confirmed", tone: "warning", icon: "triangle-alert" });
    // Not an order GRIDGO takes a new receipt for.
    expect(orderWaitingOn(order)).toBe("GRIDGO could not confirm your payment. Message GRIDGO with your receipt.");
  });

  it("asks for a new receipt when GRIDGO takes one, and says a kept receipt is being checked", () => {
    const at = "2026-12-18T01:00:00Z";
    const release = { method: "qr_ph", kind: "receipt_under_limit", at, receiptRejected: { at } };
    const rejected = express("not_submitted", {}, { release }, { rejectedAt: at });
    // The resend rules read the installment under its current name.
    const initial = { ...rejected.payments!.downpayment!, rejectedAt: at };
    const resend = { ...rejected, payments: { initial }, expressOrder: { ...rejected.expressOrder!, acceptFlow: 2 } } as Order;
    expect(orderStateMeta(resend).label).toBe("Payment not confirmed");
    expect(orderWaitingOn(resend)).toBe("GRIDGO could not confirm your payment. Open the order to send a new receipt.");

    const kept = { ...resend, expressOrder: { ...resend.expressOrder!, payment: { ...resend.expressOrder!.payment!, lateReceipt: { at } } } } as unknown as Order;
    expect(orderStateMeta(kept).label).toBe("Checking your payment");
    expect(orderWaitingOn(kept)).toBe("GRIDGO is checking the receipt you sent.");
  });

  it("takes an unknown payment status as paid only when the order's own summary says paid", () => {
    expect(orderStateMeta(express("gateway_settled", { paymentStatus: "paid" })).label).toBe("Payment confirmed");
    expect(orderStateMeta(express("awaiting_capture", { paymentStatus: "unpaid" })).label).toBe("Ready for production");
    expect(orderStateMeta(express("legacy_confirmed", { payments: undefined, balanceMinor: 0 })).label).toBe("Payment confirmed");
  });

  it("names the shop counter only for an Express pickup", () => {
    const due = order({ state: "payment_authorized", paymentStatus: "cash_due" });
    expect(orderWaitingOn({ ...due, fulfillmentMode: "delivery" })).toBe("The shop starts your job next. Pay the rider in cash.");
    expect(orderWaitingOn({ ...due, fulfillmentMode: "pickup" })).toBe("The shop starts your job next.");
  });

  it("claims nothing for a payment that is simply not submitted", () => {
    const order = pricedOrder({ state: "payment_authorized" });
    expect(orderStateMeta(order).label).toBe("Ready for production");
    expect(orderWaitingOn(order)).not.toMatch(CONFIRMED);
  });

  it.each([
    ["a confirmed payment", express("confirmed")],
    ["a legacy confirmed payment", express("legacy_confirmed")],
    ["counter cash the shop confirmed", express("confirmed", {}, { method: "cash_at_pickup" })],
    ["a voucher that covers the whole order", express("not_submitted", { totalMinor: 0 }, {}, { amountMinor: 0 })],
    ["an older order with no payment detail", order({ state: "payment_authorized", balanceMinor: 0 })],
  ])("still reads %s as confirmed", (_name, paid) => {
    expect(orderStateMeta(paid).label).toBe("Payment confirmed");
    expect(orderWaitingOn(paid)).toMatch(CONFIRMED);
  });
});

// QA dev-voucherhistory-20261218: a ready Express pickup told its client to wait for a rider to
// bring the job to the office. It is collected at the shop that printed it.
describe("Express pickup is collected at the shop", () => {
  const ready = (overrides: Partial<Order>) =>
    ({ id: "o", title: "Flyers", state: "ready_for_dispatch", fulfillmentMode: "pickup", payments: {}, ...overrides }) as Order;

  it.each([
    ["orderType", { orderType: "express" }],
    ["the Express projection alone", { expressOrder: {} as Order["expressOrder"] }],
  ])("by %s", (_name, fields) => {
    const order = ready(fields as Partial<Order>);
    expect(collectsAtShop(order)).toBe(true);
    expect(collectsAtOffice(order)).toBe(false);
    expect(orderWaitingOn(order)).toBe("Your order is ready at the shop. Collect it at the shop's counter.");
  });

  it("leaves GRIDGO Office pickup and delivery as they were", () => {
    expect(collectsAtShop(ready({}))).toBe(false);
    expect(collectsAtOffice(ready({}))).toBe(true);
    expect(orderWaitingOn(ready({}))).toBe("The job is packed and waiting for a rider to bring it to the office.");
    const delivery = ready({ fulfillmentMode: "delivery", orderType: "express" });
    expect(collectsAtShop(delivery)).toBe(false);
    expect(orderWaitingOn(delivery)).toBe("The job is packed and waiting for a rider.");
  });
});
