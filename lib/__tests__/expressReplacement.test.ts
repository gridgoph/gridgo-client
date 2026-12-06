import type { ExpressFileReplacement, ExpressReplacementQuote, Order, Refund } from "@/lib/api";
import { openChangeRequest } from "@/lib/orderChanges";
import { acceptFirstStage } from "@/lib/acceptFirst";
import {
  canReplaceFile,
  changesLeftLine,
  fileChangeEntry,
  replacementOutcome,
  replacementPriceLines,
  replacementRefundHeadline,
  replacementRisk,
  replacementSendLabel,
  replacementSlotNote,
} from "@/lib/expressReplacement";
import { mapOrder } from "@/test/priceDiscussionFixtures";
import { acceptFirstOrder, acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

const paid: ExpressReplacementQuote = { mode: "paid_reaccept", quoteStatus: "priced", oldUnitCount: 12, canSend: true };

it.each([1100, 4350])("sends a lower or equal quote of %i to the shop without a top-up", (quotedTotalMinor) => {
  const quote = { ...paid, quotedTotalMinor, differenceMinor: 0 };
  expect(replacementPriceLines(quote)?.heading).toBe("Nothing more to pay");
  expect(replacementSendLabel(quote)).toBe("Send replacement to shop");
});

it("leads a lower quote with what was paid and says the difference is not returned (finding 3)", () => {
  const lines = replacementPriceLines({ ...paid, paidTotalMinor: 1700, quotedTotalMinor: 1100, differenceMinor: 0 });
  expect(lines).toEqual({
    heading: "Nothing more to pay",
    detail: "You paid ₱17.00. This file would cost ₱11.00, but the difference is not returned.",
  });
  expect(lines?.heading).not.toMatch(/11\.00/);
});

it("says what a refusal costs on every sendable quote (finding 1)", () => {
  expect(replacementRisk({ ...paid, quotedTotalMinor: 1100 })).toMatch(/cancelled and refunded in full/);
  expect(replacementRisk({ ...paid, requiresPayment: true, differenceMinor: 50 })).toMatch(/everything you paid is refunded/);
  expect(replacementRisk({ ...paid, mode: "resend" })).toMatch(/you choose another printer/);
  expect(replacementRisk({ ...paid, quoteStatus: "no_shop_price" })).toBeNull();
});

it("counts the changes left and says when none are left (finding 7)", () => {
  expect(changesLeftLine(2)).toBe("You can change the file until printing starts · 2 changes left");
  expect(changesLeftLine(1)).toMatch(/1 change left$/);
  expect(changesLeftLine(0)).toBe("No file changes left.");
});

it("never tells a client they asked for a refund GRIDGO raised (finding 2)", () => {
  const refund = { status: "requested", destination: null } as unknown as Refund;
  expect(replacementRefundHeadline(refund, 3250)).toEqual({
    headline: "GRIDGO is returning ₱32.50",
    detail: "The shop couldn't take your new file, so this order is cancelled. Add your receiving QR so Operations can send the money.",
  });
  expect(replacementRefundHeadline({ ...refund, status: "paid" }, 3250)).toBeNull();
});

it("says why printing waits while a file change is open (finding 6)", () => {
  const order = acceptFirstOrder({}, {
    fileReplacement: { changesLeft: 1, locked: false, latest: null, pending: { id: "r", answerBy: "" } },
  });
  expect(fileChangeEntry(order)?.line).toMatch(/^Printing waits for the shop/);
  expect(fileChangeEntry(acceptFirstOrder({}, {}))).toBeNull();
});

it("requires a separate decision for a missing price and never offers an unavailable top-up", () => {
  const unpriced = { ...paid, canSend: false, quoteStatus: "no_shop_price" } as const;
  expect(replacementSendLabel(unpriced)).toBe("Cancel order and get a refund");
  expect(replacementSendLabel({ ...unpriced, mode: "resend" })).toBe("Find another printer");
  expect(replacementSendLabel({ ...paid, canSend: false, requiresPayment: true })).toBeNull();
  expect(replacementSendLabel({ ...paid, mode: "resend", canSend: undefined, quoteStatus: "awaiting_shop" })).toBe(
    "Send replacement to shop",
  );
});

it.each(["discussion_map", "discussion_choice"] as const)(
  "reopens %s only after the replacement refund settles",
  (status) => {
    const refund = { id: "refund", status: "owed", amountMinor: 4350 };
    const replacement: ExpressFileReplacement = {
      changesLeft: 1,
      locked: false,
      pending: null,
      latest: { id: "replacement", shopAnswer: "declined" },
      refund,
    };
    const order = acceptFirstOrder(
      { state: "cancelled" },
      {
        acceptFlow: undefined,
        fileReplacement: replacement,
        reroute: { status, options: ["pick"] } as NonNullable<NonNullable<Order["expressOrder"]>["reroute"]>,
      },
    );
    expect(acceptFirstStage(order, Date.now())).toBe("later");
    refund.status = "paid";
    expect(acceptFirstStage(order, Date.now())).toBe(status);
  },
);

it("reports acceptance and proof expiry from the order read", () => {
  const record = { changesLeft: 1, locked: false, pending: null, latest: { id: "replace", shopAnswer: "accepted" } };
  const order = acceptFirstOrder({}, { fileReplacement: record });
  expect(replacementOutcome(order)).toBe("The shop accepted your replacement.");
  record.latest.shopAnswer = "payment_expired";
  expect(replacementOutcome(order)).toMatch(/Top-up timed out.*original file/);
});

it("keeps the Express top-up out of the ordinary change payment form", () => {
  const payment = {
    id: "replace",
    changeId: "change",
    version: 1,
    status: "pending_payment",
    amountMinor: 1050,
    payBy: "",
    simulated: true,
  };
  const order = acceptFirstOrder(
    {
      changeRequests: [
        { id: payment.changeId, status: "pending_payment" } as NonNullable<Order["changeRequests"]>[number],
      ],
    },
    {
      fileReplacement: {
        changesLeft: 2,
        locked: false,
        pending: null,
        latest: { id: "replace", shopAnswer: "awaiting_payment" },
        payment,
      },
    },
  );
  expect(openChangeRequest(order)).toBeNull();
});

it.each(["discussion_map", "discussion_choice"] as const)("prefers a replacement %s over an obsolete initial Pay window", (status) => {
  const order = acceptedOrder([QR_OPTION], {
    fileReplacement: { changesLeft: 1, locked: false, pending: null, latest: { id: "replace", shopAnswer: "no_shop_price" } },
    reroute: { ...mapOrder().expressOrder!.reroute!, status },
  });
  expect(acceptFirstStage(order, Date.now())).toBe(status);
});

it("words a paid no-price decision as cancelling this order (review finding 3)", () => {
  const unpriced = { ...paid, canSend: false, quoteStatus: "no_shop_price" } as const;
  expect(replacementSendLabel(unpriced)).toBe("Cancel order and get a refund");
  expect(replacementSlotNote(unpriced, 2)).toBe("Confirming uses 1 of your 2 changes left.");
  expect(replacementSlotNote({ ...paid, requiresPayment: true, differenceMinor: 50 }, 1)).toBe(
    "Uses 1 of your 1 change left once Operations confirms your top-up. Cancelling the top-up keeps it.",
  );
  expect(replacementSlotNote({ ...paid, quotedTotalMinor: 1100 }, 2)).toBe("Sending uses 1 of your 2 changes left.");
});

// Review of #558, finding 3: Change file follows GRIDGO's real payment lock.
it("does not offer Change file once GRIDGO holds the price for payment", () => {
  const ready = acceptedOrder([QR_OPTION], { printSettings: [{ fileId: "old" }] as never }, {
    productionItems: [{ id: "line", itemName: "Document" }] as never,
    payments: { initial: { status: "not_submitted" } } as never,
  });
  const order = ready;
  const now = Date.parse(order.expressOrder!.payBy!) - 60_000;
  expect(canReplaceFile(ready, true, now)).toBe(true);
  const held = { ...ready, expressOrder: { ...ready.expressOrder!, payment: { ...ready.expressOrder!.payment!, start: { at: "t", amountMinor: 4350, expiresAt: null } } } } as Order;
  expect(canReplaceFile(held, true, now)).toBe(false);
});

// Confirmation review of #558, item 3: GRIDGO refuses only the unpaid change under a live lock.
it("keeps Change file for an eligible paid order before printing, whatever start it carries", () => {
  const base = acceptedOrder([QR_OPTION], { printSettings: [{ fileId: "old" }] as never }, {
    state: "payment_authorized",
    productionItems: [{ id: "line", itemName: "Document" }] as never,
    payments: { initial: { status: "confirmed", method: "qr_manual" }, final_online: { status: "not_required" } } as never,
  });
  const paid = { ...base, expressOrder: { ...base.expressOrder!, payment: { ...base.expressOrder!.payment!, start: { at: "t", amountMinor: 4350, expiresAt: null }, release: { method: "qr_ph", kind: "receipt_under_limit", at: "t" } } } } as Order;
  expect(canReplaceFile(paid, true, Date.parse(base.expressOrder!.payBy!) - 60_000)).toBe(true);
});
