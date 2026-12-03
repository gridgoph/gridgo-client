import {
  acceptFirstStage,
  candidateRows,
  clientPerPageWords,
  clockLabel,
  defaultPayMethod,
  feeRuleLabel,
  feeRuleRateBps,
  moneyRows,
  nextInSortLabel,
  payChoices,
  pickupPointTitle,
  priceAgainst,
  qrReleaseLine,
  refusalLine,
  refusedShopsLine,
  refusalOf,
  reviewHoursLine,
  stageTitle,
  walkLine,
} from "@/lib/acceptFirst";
import type { ExpressRerouteCandidate } from "@/lib/api";
import { acceptedOrder, acceptFirstOrder, FIXED_NOW, MONEY, QR_OPTION } from "@/test/acceptFirstFixtures";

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
});

describe("money", () => {
  it("states printing as pages × the shop's price, the fee rule, then the total", () => {
    expect(moneyRows(MONEY, { showFee: true, delivery: false, home: false })).toEqual([
      { label: "Printing · 12 pages × ₱3 · shop price", value: "₱36" },
      { label: "GRIDGO fee · 20% (min ₱5)", value: "₱7.50" },
      { label: "Total", value: "₱43.50", strong: true },
    ]);
  });

  it("says the minimum when the minimum is what applied", () => {
    const one = { ...MONEY, printingMinor: 100, gridgoFeeMinor: 500, totalMinor: 600, printedPages: 1, feeRule: { ...MONEY.feeRule, applied: "minimum" as const } };
    expect(moneyRows(one, { showFee: true, delivery: false, home: false })).toEqual([
      { label: "Printing · 1 page × ₱1 · shop price", value: "₱1" },
      { label: "GRIDGO fee · min ₱5", value: "₱5" },
      { label: "Total", value: "₱6", strong: true },
    ]);
  });

  it("keeps the fee inside Printing when Operations switched it off", () => {
    const rows = moneyRows(MONEY, { showFee: false, delivery: false, home: false });
    expect(rows.map((row) => row.label).join(" ")).not.toMatch(/fee/i);
    expect(rows[0]).toEqual({ label: "Printing · 12 pages", value: "₱43.50" });
  });

  it("adds the rider for a delivery", () => {
    const rows = moneyRows({ ...MONEY, deliveryFeeMinor: 3900, totalMinor: 8250 }, { showFee: true, delivery: true, home: true });
    expect(rows).toContainEqual({ label: "Delivery · rider", value: "₱39" });
    expect(rows[1].label).toBe("GRIDGO fee · 20%");
  });

  // Review of #517: GRIDGO's cut in pesos appears on no client screen, so a
  // pricier shop's printing carries the fee inside it and the fee row is an
  // explainer with no amount. The total is the API's either way.
  const PRICIER: ExpressRerouteCandidate = { supplierId: "b", name: "B", printerType: "shop", distanceMeters: 450, readyAt: null, printingMinor: 4320, gridgoFeeMinor: 960, deliveryFeeMinor: 0, totalMinor: 5280, previousTotalMinor: 4350 };

  it("shows a pricier shop's fee-inclusive printing and new total, the fee only as an explainer", () => {
    const rows = candidateRows(PRICIER, { pages: 12, showFee: true, feeRateBps: feeRuleRateBps(MONEY.feeRule) });
    expect(rows).toEqual([
      { label: "12 pages × ₱4.40", value: "₱52.80" },
      { label: "Service fee", value: "", explainFee: { rateBps: 2000 } },
      { label: "New total", value: "₱52.80", strong: true, note: "was ₱43.50" },
    ]);
    expect(rows.map((row) => row.value)).not.toContain("₱9.60");
  });

  it("drops the explainer, not the money, when Operations switched the fee off", () => {
    const rows = candidateRows(PRICIER, { pages: 12, showFee: false, feeRateBps: 2000 });
    expect(rows).toEqual([
      { label: "12 pages × ₱4.40", value: "₱52.80" },
      { label: "New total", value: "₱52.80", strong: true, note: "was ₱43.50" },
    ]);
  });

  it("names no rate when the minimum fee applied", () => {
    expect(feeRuleRateBps({ ...MONEY.feeRule, applied: "minimum" })).toBeNull();
    expect(feeRuleRateBps(MONEY.feeRule)).toBe(2000);
  });

  it("prices a page as the client pays it, fee inside", () => {
    expect(clientPerPageWords(4320, 960, 12)).toBe("₱4.40/page");
    expect(clientPerPageWords(3600, 750, 12)).toBe("about ₱3.63/page");
    expect(clientPerPageWords(3600, 750, 0)).toBeNull();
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
