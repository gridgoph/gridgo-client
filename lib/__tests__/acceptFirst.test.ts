import {
  acceptFirstStage,
  backdropPinCards,
  candidateRows,
  CLOCK_CHECKING,
  clockFraction,
  clockLabel,
  defaultPayMethod,
  exhaustedLine,
  liveOrderTotalMinor,
  moneyRows,
  nextInSortLabel,
  offeredShopPin,
  payChoices,
  pickupPointTitle,
  priceAgainst,
  priceCheckWords,
  qrReleaseLine,
  refusalLine,
  refusedShopsLine,
  refusalOf,
  rerouteErrorLine,
  reviewHoursLine,
  stageTitle,
  walkLine,
} from "@/lib/acceptFirst";
import { printerPins } from "@/lib/printerMap";
import { SERVICE_FEE_EXPLAINER } from "@/lib/serviceFee";
import { acceptedOrder, acceptFirstOrder, FIXED_NOW, MONEY, QR_OPTION, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";

const CASH = { method: "cash_at_pickup", available: true, reason: null };
const NO_CASH = { method: "cash_at_pickup", available: false, reason: "home_printer_qr_only" };

describe("acceptFirstStage", () => {
  it("waits on the first shop, then reads a moved request as rerouted", () => {
    expect(acceptFirstStage(acceptFirstOrder(), FIXED_NOW)).toBe("waiting");
    const second = acceptFirstOrder({}, { request: { requestId: "order_1", attempt: 2, previousOrderId: "order_0", nextOrderId: null, shopInRound: 2, shopsPerRound: 3 } });
    expect(acceptFirstStage(second, FIXED_NOW)).toBe("rerouted");
  });

  it("follows the server's reroute holds", () => {
    const held = (status: string) => acceptFirstOrder({}, { reroute: { status, at: "", expiresAt: null, nextOrderId: null, retryUntil: null, candidate: null, searchAway: null, options: [] } });
    expect(acceptFirstStage(held("price_check"), FIXED_NOW)).toBe("price_check");
    expect(acceptFirstStage(held("exhausted"), FIXED_NOW)).toBe("exhausted");
    expect(acceptFirstStage(held("retrying"), FIXED_NOW)).toBe("retrying");
  });

  it("hands a moved attempt over to the next one", () => {
    const moved = acceptFirstOrder({ state: "cancelled" }, { status: "moved", request: { requestId: "order_1", attempt: 1, previousOrderId: null, nextOrderId: "order_2", shopInRound: 1, shopsPerRound: 3 } });
    expect(acceptFirstStage(moved, FIXED_NOW)).toBe("follow");
  });

  it("asks for payment once accepted, and says when the five minutes ran out", () => {
    const order = acceptedOrder([CASH, QR_OPTION]);
    expect(acceptFirstStage(order, FIXED_NOW)).toBe("pay");
    expect(acceptFirstStage(order, FIXED_NOW + 6 * 60_000)).toBe("pay_expired");
    // Once GRIDGO's sweep cancels it, the event still says why.
    const cancelled = acceptFirstOrder({ state: "cancelled" }, { status: "cancelled", events: [{ state: "accepted", at: "" }, { state: "payment_expired", at: "" }, { state: "cancelled", at: "" }] });
    expect(acceptFirstStage(cancelled, FIXED_NOW)).toBe("pay_expired");
  });

  it("reads GRIDGO's check over the limit, and printing on a receipt under it", () => {
    expect(acceptFirstStage(acceptFirstOrder({ state: "initial_payment_review" }, { status: "accepted" }), FIXED_NOW)).toBe("checking_payment");
    const released = acceptFirstOrder(
      { state: "payment_authorized" },
      { status: "accepted", payment: { method: "qr_ph", release: { method: "qr_ph", kind: "receipt_under_limit", at: "" }, review: null, status: "pending_confirmation", options: null } },
    );
    expect(acceptFirstStage(released, FIXED_NOW)).toBe("printing_receipt");
    // Cash at pickup goes straight on to the order as before.
    const cash = acceptFirstOrder(
      { state: "payment_authorized" },
      { status: "accepted", payment: { method: "cash_at_pickup", release: { method: "cash_at_pickup", kind: "cash_at_pickup", at: "" }, review: null, status: "not_submitted", options: null } },
    );
    expect(acceptFirstStage(cash, FIXED_NOW)).toBe("later");
  });

  it("leaves every older Express order alone", () => {
    expect(acceptFirstStage(acceptFirstOrder({}, { acceptFlow: undefined }), FIXED_NOW)).toBe("later");
  });
});

describe("titles", () => {
  it("names each screen as the report does", () => {
    expect(stageTitle("waiting", { shop: "X", home: false, method: null })).toBe("Waiting for the shop");
    expect(stageTitle("rerouted", { shop: "X", home: false, method: null })).toBe("Finding a shop");
    expect(stageTitle("exhausted", { shop: "X", home: false, method: null })).toBe("No shop yet");
    expect(stageTitle("pay", { shop: "X", home: false, method: "cash_at_pickup" })).toBe("Shop accepted");
    expect(stageTitle("pay", { shop: "X", home: false, method: "qr_ph" })).toBe("Pay");
    expect(stageTitle("pay", { shop: "Home printer", home: true, method: "qr_ph" })).toBe("Printer accepted");
    expect(stageTitle("checking_payment", { shop: "X", home: false, method: null })).toBe("Checking payment");
  });

  // dev-client-layout-20261218: from text 1.3 "Checking payment" ended in an ellipsis in the header.
  it("keeps the checking title to one word at large text", () => {
    expect(stageTitle("checking_payment", { shop: "X", home: false, method: null, compact: true })).toBe("Checking");
    expect(stageTitle("resend_checking", { shop: "X", home: false, method: null, compact: true })).toBe("Checking");
    expect(stageTitle("resend_checking", { shop: "X", home: false, method: null })).toBe("Checking payment");
    expect(stageTitle("resend_receipt", { shop: "X", home: false, method: null, compact: true })).toBe("New receipt");
    expect(stageTitle("resend_receipt", { shop: "X", home: false, method: null })).toBe("Send a new receipt");
  });
});

describe("money", () => {
  it("states printing as pages × the shop's price, GRIDGO's fee as sent, then the total", () => {
    expect(moneyRows(MONEY, { showFee: true, delivery: false, home: false })).toEqual([
      { label: "Printing · 12 pages × ₱3 · shop price", value: "₱36" },
      { label: "GRIDGO service fee", value: "₱7.50", explainer: SERVICE_FEE_EXPLAINER },
      { label: "Total", value: "₱43.50", strong: true },
    ]);
  });

  // Review B4: the server rounds printing plus fee up to the next ₱0.50, so
  // "min ₱5" sat beside ₱5.49 and "20% (min ₱5)" beside ₱5.50 on ₱26 printing.
  // The row is the fee's name and GRIDGO's amount, never a rule it does not produce.
  it("names no rule beside a fee the rule does not produce", () => {
    const minimum = { ...MONEY, printingMinor: 501, gridgoFeeMinor: 549, totalMinor: 1050, printedPages: 1, feeRule: { ...MONEY.feeRule, applied: "minimum" as const } };
    expect(moneyRows(minimum, { showFee: true, delivery: false, home: false })[1]).toEqual({
      label: "GRIDGO service fee",
      value: "₱5.49",
      explainer: SERVICE_FEE_EXPLAINER,
    });
    const rate = { ...MONEY, printingMinor: 2600, gridgoFeeMinor: 550, totalMinor: 3150, printedPages: 13 };
    expect(moneyRows(rate, { showFee: true, delivery: false, home: false })[1]).toEqual({
      label: "GRIDGO service fee",
      value: "₱5.50",
      explainer: SERVICE_FEE_EXPLAINER,
    });
  });

  it("keeps the fee inside Printing when Operations switched it off", () => {
    const rows = moneyRows(MONEY, { showFee: false, delivery: false, home: false });
    expect(rows.map((row) => row.label).join(" ")).not.toMatch(/fee/i);
    expect(rows[0]).toEqual({ label: "Printing · 12 pages", value: "₱43.50" });
  });

  it("adds the rider for a delivery", () => {
    const rows = moneyRows({ ...MONEY, deliveryFeeMinor: 3900, totalMinor: 8250 }, { showFee: true, delivery: true, home: true });
    expect(rows).toContainEqual({ label: "Delivery · rider", value: "₱39" });
    expect(rows[1].label).toBe("GRIDGO service fee");
  });

  it("shows a pricier shop's new total against the old one", () => {
    const rows = candidateRows(
      { supplierId: "b", name: "B", printerType: "shop", distanceMeters: 450, readyAt: null, printingMinor: 4800, gridgoFeeMinor: 1000, deliveryFeeMinor: 0, totalMinor: 5800, previousTotalMinor: 4350 },
      { pages: 12, showFee: true },
    );
    // Not labelled with the previous shop's rule: the candidate's fee is its own (review B4).
    expect(rows).toEqual([
      { label: "12 pages × ₱4", value: "₱48" },
      { label: "GRIDGO service fee", value: "₱10", explainer: SERVICE_FEE_EXPLAINER },
      { label: "New total", value: "₱58", strong: true, note: "was ₱43.50" },
    ]);
  });

  // 7AF18935: the candidate sends its discounted total, not the discount.
  it("names a discounted candidate's gap as its discount, so the rows add up to the new total", () => {
    const candidate = { supplierId: "b", name: "B", printerType: "shop", distanceMeters: 450, readyAt: null, printingMinor: 5400, gridgoFeeMinor: 1100, deliveryFeeMinor: 8900, totalMinor: 14650, previousTotalMinor: 12000 };
    expect(candidateRows(candidate, { pages: 18, showFee: true })).toEqual([
      { label: "18 pages × ₱3", value: "₱54" },
      { label: "GRIDGO service fee", value: "₱11", explainer: SERVICE_FEE_EXPLAINER },
      { label: "Delivery · rider", value: "₱89" },
      { label: "Discount", value: "−₱7.50" },
      { label: "New total", value: "₱146.50", strong: true, note: "was ₱120.00" },
    ]);
    // Parts below the total cannot be explained: the new total stands alone.
    expect(candidateRows({ ...candidate, totalMinor: 16000 }, { pages: 18, showFee: true })).toEqual([
      { label: "New total", value: "₱160", strong: true, note: "was ₱120.00" },
    ]);
  });

  it("says same price or cheaper, never a higher one, for an automatic move", () => {
    expect(priceAgainst(4350, 4350)).toBe("same price");
    expect(priceAgainst(4000, 4350)).toBe("₱3.50 cheaper");
    expect(priceAgainst(5000, 4350)).toBeNull();
  });
});

describe("paying", () => {
  it("defaults to cash at pickup only when the API offers it", () => {
    const withCash = acceptedOrder([CASH, QR_OPTION]).expressOrder?.payment?.options;
    expect(defaultPayMethod(withCash)).toBe("cash_at_pickup");
    const noCash = acceptedOrder([{ ...CASH, available: false, reason: "cash_disabled" }, QR_OPTION]).expressOrder?.payment?.options;
    expect(defaultPayMethod(noCash)).toBe("qr_ph");
  });

  it("crosses cash out for a home printer with its reason", () => {
    expect(payChoices([NO_CASH, QR_OPTION]).cash).toEqual({ method: "cash_at_pickup", available: false, reason: "Not for home printers" });
  });

  it("says when the shop starts on a QR receipt", () => {
    expect(qrReleaseLine(QR_OPTION, 4350)).toBe("Under ₱300, the shop starts printing as soon as you send it.");
    expect(qrReleaseLine({ ...QR_OPTION, shopStartsOnReceipt: false, reviewMinutes: 3 }, 36000)).toBe(
      "Over ₱300, GRIDGO checks it within 3 min before printing.",
    );
    expect(reviewHoursLine({ opens: "08:00", closes: "17:00" })).toBe("8 AM – 5 PM");
  });
});

describe("words", () => {
  it("counts down in minutes and seconds", () => {
    expect(clockLabel(new Date(FIXED_NOW + 42_000).toISOString(), FIXED_NOW)).toBe("0:42");
    expect(clockLabel(new Date(FIXED_NOW + 292_000).toISOString(), FIXED_NOW)).toBe("4:52");
    expect(clockLabel(new Date(FIXED_NOW - 1000).toISOString(), FIXED_NOW)).toBe("0:00");
  });

  it("says who refused, with no charge", () => {
    expect(refusalLine("Lantaw Prints", "declined")).toBe("Lantaw Prints is busy right now. No charge was made.");
    expect(refusalLine("Lantaw Prints", "timed_out")).toBe("Lantaw Prints did not answer in time. No charge was made.");
    // UX review C-07: who declined and who never answered, in their own words.
    expect(refusedShopsLine([{ name: "Lantaw Prints", outcome: "declined" }, { name: "Copy Corner", outcome: null }])).toBe("Lantaw Prints and Copy Corner declined.");
    expect(refusedShopsLine([{ name: "Lantaw Prints", outcome: "timed_out" }])).toBe("No answer from Lantaw Prints.");
    expect(refusedShopsLine([{ name: "Lantaw Prints", outcome: "timed_out" }, { name: "Copy Corner", outcome: "declined" }])).toBe(
      "Copy Corner declined. No answer from Lantaw Prints.",
    );
    expect(refusalOf({ events: [{ state: "sending", at: "" }, { state: "timed_out", at: "" }] })).toBe("timed_out");
  });

  it("names the next shop by the client's own sort", () => {
    expect(nextInSortLabel("nearby")).toBe("Next nearest");
    expect(nextInSortLabel("lowest_price")).toBe("Next cheapest");
  });

  it("reads a home printer's pickup point", () => {
    const point = { kind: "guardhouse", description: "Green gate by the chapel", distanceMeters: 450, walkingTimeMinutes: 6 };
    expect(pickupPointTitle(point)).toBe("Guardhouse · Green gate by the chapel");
    expect(walkLine(point)).toBe("450 m · 6 min walk");
  });
});

// Review of #517 (C-07): an offer at the same price said the next shop "costs more".
describe("the price check's words", () => {
  it("says costs more only for a pricier shop, with the automatic-move note", () => {
    expect(priceCheckWords({ totalMinor: 2400, previousTotalMinor: 1900 }, "A declined.")).toEqual({
      title: "The next shop costs more",
      line: "A declined. We only move you to a pricier shop if you say yes.",
      automaticNote: true,
    });
  });

  it("says the same or less, never more, and leaves off the automatic-move note", () => {
    const same = priceCheckWords({ totalMinor: 1900, previousTotalMinor: 1900 }, "No answer from A.");
    expect(same).toEqual({ title: "The next shop costs the same", line: "No answer from A. We move you to the next shop when you say yes.", automaticNote: false });
    expect(priceCheckWords({ totalMinor: 1500, previousTotalMinor: 1900 }, "A declined.").title).toBe("The next shop costs less");
  });
});

// Review of #517 (C-07): reopened from Orders, the map's only pin was the shop that did not answer.
describe("the map on a reopened price check", () => {
  const reroute = (candidate: Record<string, unknown>) =>
    acceptFirstOrder({}, { reroute: { status: "price_check", at: "", expiresAt: null, nextOrderId: null, retryUntil: null, searchAway: null, options: [], candidate } as never });
  const candidate = { supplierId: "shop_b", name: "B", printerType: "shop", distanceMeters: 2000, readyAt: null, printingMinor: 1900, gridgoFeeMinor: 500, deliveryFeeMinor: 0, totalMinor: 2400, previousTotalMinor: 1900 };

  it("pins the offered shop where the client saw it", () => {
    expect(offeredShopPin(reroute(candidate), { shop_b: { location: { lat: 7.1, lng: 125.6 }, printerType: "shop" } })).toEqual({ lat: 7.1, lng: 125.6 });
  });

  it("draws no pin for an offered shop it cannot place, or a home printer", () => {
    expect(offeredShopPin(reroute(candidate), {})).toBe("none");
    expect(offeredShopPin(reroute({ ...candidate, printerType: "home" }), { shop_b: { location: { lat: 7.1, lng: 125.6 } } })).toBe("none");
  });

  it("leaves every other state to the order's own pin", () => {
    expect(offeredShopPin(acceptFirstOrder(), {})).toBeNull();
  });
});

describe("the pay window without GRIDGO's time (review of #519)", () => {
  const order = { state: "awaiting_initial_payment", expressOrder: { acceptFlow: 2, status: "accepted", payBy: new Date(1_000_000).toISOString(), payment: { status: "not_submitted", options: { payBy: new Date(1_000_000).toISOString() } } } } as never;
  it("never closes on a fast phone clock, and closes on GRIDGO's", () => {
    expect(acceptFirstStage(order, 1_000_000 + 360_000, false)).not.toBe("pay_expired");
    expect(acceptFirstStage(order, 1_000_000 + 360_000, true)).toBe("pay_expired");
  });
  it("draws no figure on an unknown clock, and a full ring", () => {
    expect(clockLabel(new Date(1_000_000).toISOString(), 1_000_000 - 660_000, false)).toBe(CLOCK_CHECKING);
    expect(clockLabel(new Date(1_000_000).toISOString(), 1_000_000 - 60_000, true)).toBe("1:00");
    expect(clockFraction(new Date(1_000_000).toISOString(), 300, 1_000_000 + 60_000, false)).toBe(1);
  });
});

describe("exhausted round wording (1210N)", () => {
  const request = (shopInRound: number) => ({ requestId: "r", attempt: 1, previousOrderId: null, nextOrderId: null, shopInRound, shopsPerRound: 3 });
  it("counts the shops this round really asked, never the round limit", () => {
    expect(exhaustedLine({ request: request(2), events: [] })).toBe("We asked 2 shops. Nothing was charged.");
    expect(exhaustedLine({ request: request(1), events: [{ state: "timed_out", at: "" }] })).toBe("The shop did not answer in time. Nothing was charged.");
    expect(exhaustedLine({ request: request(1), events: [{ state: "declined", at: "" }] })).toBe("The shop said no. Nothing was charged.");
    expect(exhaustedLine({ events: [] })).toBe("Nothing was charged.");
  });
  it("says a re-picked shop timed out rather than said no", () => {
    expect(rerouteErrorLine("express_shop_already_asked", "timed_out")).toBe("That shop did not answer in time. Pick another one.");
    expect(rerouteErrorLine("express_shop_already_asked", "declined")).toBe("That shop already said no. Pick another one.");
    expect(rerouteErrorLine("express_shop_already_asked")).toBe("That shop already had this request. Pick another one.");
  });
});

describe("backdropPinCards after price changes", () => {
  it("replaces the active shop's stale pin total after the shop lowers the price, leaving other shops alone", () => {
    const oldShopA = {
      ...SHOP_A,
      price: { totalMinor: 2400, printedPages: 20, perPageMinor: 100, perPageMixed: false },
      quote: { totalMinor: 2400, clientItemSubtotalMinor: 2400 } as never,
    };
    const oldShopB = {
      ...SHOP_B,
      price: { totalMinor: 8050, printedPages: 20, perPageMinor: 350, perPageMixed: false },
      quote: { totalMinor: 8050, clientItemSubtotalMinor: 8050 } as never,
    };
    const lowered = acceptedOrder(
      [QR_OPTION],
      { money: { ...MONEY, printingMinor: 1500, gridgoFeeMinor: 500, discountMinor: 75, totalMinor: 1925, printedPages: 20 } },
      { totalMinor: 1925 },
    );
    expect(liveOrderTotalMinor(lowered)).toBe(1925);
    const updated = backdropPinCards([oldShopA, oldShopB], lowered);
    const pins = printerPins(updated, { selectedId: SHOP_A.supplierId, areas: {}, minimumMinor: null });
    expect(pins.find((pin) => pin.id === SHOP_A.supplierId)).toMatchObject({ label: "₱19.25", priceMinor: 1925 });
    expect(pins.find((pin) => pin.id === SHOP_B.supplierId)).toMatchObject({ label: "₱80.50", priceMinor: 8050 });
  });

  it("uses the offered candidate's total on a price check, and updates agreed Ask-price pins", () => {
    const check = acceptFirstOrder(
      {},
      {
        reroute: {
          status: "price_check",
          at: "",
          expiresAt: null,
          nextOrderId: null,
          retryUntil: null,
          searchAway: null,
          options: [],
          candidate: {
            supplierId: SHOP_B.supplierId,
            name: SHOP_B.name,
            printerType: "shop",
            distanceMeters: 450,
            readyAt: null,
            printingMinor: 7000,
            gridgoFeeMinor: 1400,
            deliveryFeeMinor: 0,
            totalMinor: 8050,
            previousTotalMinor: 2400,
          },
        },
      },
    );
    const pins = printerPins(backdropPinCards([SHOP_A, SHOP_B], check), { selectedId: SHOP_B.supplierId, areas: {}, minimumMinor: null });
    expect(pins.find((pin) => pin.id === SHOP_B.supplierId)).toMatchObject({ label: "₱80.50", priceMinor: 8050 });

    const askCard = { ...SHOP_A, askPrice: true, price: null, quote: null };
    const agreedAndLowered = acceptedOrder(
      [QR_OPTION],
      {
        money: { ...MONEY, totalMinor: 1925 },
        priceChanges: [{ id: "pc_1", at: "", direction: "lowered", oldPrintingMinor: 2000, newPrintingMinor: 1500, perUnitMinor: 75, gridgoFeeMinor: 500, extrasMinor: 0, oldTotalMinor: 2400, newTotalMinor: 1925 }],
        priceDiscussion: {
          status: "agreed",
          source: "ask_price",
          startedAt: "",
          deadlineAt: null,
          listedPrintingMinor: null,
          product: null,
          offer: {
            id: "o1",
            source: "ask_price",
            sentAt: "",
            reason: null,
            note: null,
            oldPrice: null,
            newPrice: { printingMinor: 2000, perUnitMinor: 100, gridgoFeeMinor: 500 },
            extrasMinor: 0,
            deliveryFeeMinor: 0,
            discountMinor: 100,
            totalMinor: 2400,
          },
          resolvedAt: "",
          choiceDeadlineAt: null,
          destination: null,
        } as never,
      },
      { totalMinor: 1925 },
    );
    const askPins = printerPins(backdropPinCards([askCard], agreedAndLowered), { selectedId: SHOP_A.supplierId, areas: {}, minimumMinor: null });
    expect(askPins[0]).toMatchObject({ label: "₱19.25", priceMinor: 1925 });
  });
});
