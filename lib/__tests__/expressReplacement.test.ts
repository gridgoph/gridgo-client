import type { ExpressFileReplacement, ExpressReplacementQuote, Order } from "@/lib/api";
import { openChangeRequest } from "@/lib/orderChanges";
import { acceptFirstStage } from "@/lib/acceptFirst";
import { replacementOutcome, replacementQuoteText, replacementSendLabel } from "@/lib/expressReplacement";
import { mapOrder } from "@/test/priceDiscussionFixtures";
import { acceptFirstOrder, acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

const paid: ExpressReplacementQuote = { mode: "paid_reaccept", quoteStatus: "priced", oldUnitCount: 12, canSend: true };

it.each([1100, 4350])("sends a lower or equal quote of %i to the shop without a top-up", (quotedTotalMinor) => {
  const quote = { ...paid, quotedTotalMinor, differenceMinor: 0 };
  expect(replacementQuoteText(quote)).toMatch(/original charge stays the same/);
  expect(replacementSendLabel(quote)).toBe("Send replacement to shop");
});

it("requires a separate decision for a missing price and never offers an unavailable top-up", () => {
  const unpriced = { ...paid, canSend: false, quoteStatus: "no_shop_price" } as const;
  expect(replacementSendLabel(unpriced)).toBe("Request refund and reroute");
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
