import { expressOrderPrinting, expressSplit, quoteDiscounts } from "@/lib/expressMoneySplit";

// 7AF18935: the reviewed storefront delivery quote, ₱54 + ₱11 + ₱89 − ₱7.50 = ₱146.50.
const DELIVERY = { printingMinor: 5400, feeMinor: 1100, deliveryMinor: 8900, totalMinor: 14650 };

describe("expressSplit", () => {
  it("returns the parts when they add up to the total, with every named discount", () => {
    expect(expressSplit({ ...DELIVERY, discounts: quoteDiscounts({ voucherDiscountMinor: 750, voucher: { name: "Welcome" } }) })).toEqual({
      printingMinor: 5400,
      feeMinor: 1100,
      extrasMinor: 0,
      deliveryMinor: 8900,
      discounts: [{ label: "Welcome", minor: 750 }],
      totalMinor: 14650,
    });
  });

  it("uses the current Founding User name on older Express discounts", () => {
    expect(quoteDiscounts({ voucherDiscountMinor: 750, voucher: { name: "Founding Tester invite reward" } }))
      .toContainEqual({ label: "Founding User invite reward", minor: 750 });
  });

  it("never returns parts that do not add up", () => {
    expect(expressSplit(DELIVERY)).toBeNull();
    expect(expressSplit({ ...DELIVERY, totalMinor: 16000 })).toBeNull();
    expect(expressSplit({ ...DELIVERY, totalMinor: 16000, unnamedDiscount: "Discount" })).toBeNull();
  });

  it("names a gap above the total as the discount an API left unnamed", () => {
    expect(expressSplit({ ...DELIVERY, unnamedDiscount: "Discount" })?.discounts).toEqual([{ label: "Discount", minor: 750 }]);
  });

  it("returns nothing when printing, fee or total is unknown", () => {
    expect(expressSplit({ ...DELIVERY, printingMinor: null })).toBeNull();
    expect(expressSplit({ ...DELIVERY, feeMinor: undefined })).toBeNull();
    expect(expressSplit({ ...DELIVERY, totalMinor: null })).toBeNull();
  });
});

describe("expressOrderPrinting", () => {
  const money = { printingMinor: 5400, extrasMinor: 300, gridgoFeeMinor: 1100 };

  it("splits an Express order's Printing into the shop's printing, extras and GRIDGO's fee", () => {
    expect(expressOrderPrinting({ expressOrder: { money } }, 6800)).toEqual({ printingMinor: 5400, extrasMinor: 300, feeMinor: 1100, includesChangesMinor: 0 });
  });

  it("after a paid change, takes the combined snapshot when it is checkout Printing plus the changes", () => {
    // Checkout ₱68 Printing, then a paid ₱10 change: the snapshot is ₱78.
    const combined = { printingMinor: 6200, extrasMinor: 300, gridgoFeeMinor: 1300 };
    expect(expressOrderPrinting({ expressOrder: { money: combined } }, 6800, 1000)).toEqual({
      printingMinor: 6200,
      extrasMinor: 300,
      feeMinor: 1300,
      includesChangesMinor: 1000,
    });
    // Without the change it adds up to nothing the screen draws.
    expect(expressOrderPrinting({ expressOrder: { money: combined } }, 6800)).toBeNull();
    expect(expressOrderPrinting({ expressOrder: { money: combined } }, 6800, 900)).toBeNull();
  });

  it("leaves a regular order, a zero fee or a Printing it does not make up as it was", () => {
    expect(expressOrderPrinting({}, 6800)).toBeNull();
    expect(expressOrderPrinting({ expressOrder: { money: { ...money, gridgoFeeMinor: 0 } } }, 5700)).toBeNull();
    expect(expressOrderPrinting({ expressOrder: { money } }, 7000)).toBeNull();
  });
});
