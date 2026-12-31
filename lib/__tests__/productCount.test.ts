import { productChoiceRows, productCount, productOrderCount, receiptProductCount } from "@/lib/productionSpecs";
import { AREA, ASK, BIG, JOB, LENGTH, REAM, TABLE, TERMS, TWO_PACKS, productItem, productOrder } from "@/test/productFixtures";

describe("what a product's count means", () => {
  it.each([
    [TWO_PACKS, "2 packs of 50 (100 pieces)"], [{ ...TWO_PACKS, quantity: 1 }, "1 pack of 50 (50 pieces)"],
    [BIG, "20 packs of 50 (1,000 pieces)"], [AREA, "3 pieces"], [LENGTH, "1 piece"], [TABLE, "100 pieces"],
    [REAM, "3 ream"], [JOB, "Whole job"], [ASK, "50 pieces"],
  ])("reads %j", (saved, expected) => {
    expect(productCount(saved, saved.quantity)).toBe(expected);
  });

  it("never guesses a unit it was not given, or labels a different count", () => {
    for (const saved of [null, undefined, "x", [], {}, { ...TWO_PACKS, packQty: undefined }, { ...TWO_PACKS, packQty: 1 },
      { ...TWO_PACKS, packQty: 2 ** 53 - 1 }, { ...REAM, unit: " " }, { ...TWO_PACKS, mode: "bundle" }]) {
      expect(productCount(saved, 2)).toBeNull();
      expect(productCount(saved, 3)).toBeNull();
    }
    expect(productCount(TWO_PACKS, 100)).toBeNull();
    expect(productOrderCount(productOrder([productItem({ ...TWO_PACKS, packQty: undefined }, 2)]))?.count).toBe("Quantity 2");
    expect(productOrderCount(productOrder([productItem(undefined, 2)]))).toBeNull();
    expect(productOrderCount({})).toBeNull();
  });

  it("keeps two choices with one name apart", () => {
    expect(productChoiceRows(productItem(TWO_PACKS, 2))).toEqual([
      { label: "Finish", value: "Matte" }, { label: "Coating", value: "Matte" }, { label: "Rush", value: "Yes" },
    ]);
  });

  it("does not repeat a pack size the issued description already has", () => {
    expect(receiptProductCount("Round stickers", TWO_PACKS, 2)).toBe("2 packs of 50 (100 pieces)");
    expect(receiptProductCount("Round stickers (pack of 50)", TWO_PACKS, 2)).toBe("2 packs (100 pieces)");
    expect(receiptProductCount("Round stickers", TWO_PACKS, 3)).toBeNull();
    expect(receiptProductCount("Round stickers", undefined, 2)).toBeNull();
  });

  it("lists the measurements and the terms agreed on an ask", () => {
    const words = (saved: { quantity: number }, extra = {}) => productChoiceRows(productItem(saved, saved.quantity, extra)).map(row => `${row.label}: ${row.value}`);
    expect(words(AREA)).toEqual(["Width: 3 ft", "Height: 2.5 ft"]);
    expect(words(LENGTH)).toEqual(["Length: 5.5 m"]);
    expect(words(TABLE)).toEqual(["Size: A6", "Material: Card"]);
    expect(words(ASK, { agreedTerms: TERMS, structuredSpec: { size: "Adult mix" } })).toEqual(
      ["Color: White", "Requested size: Adult mix", "Use: Team event", "Placement: Outdoor", "Recommended options: Heavy cotton"]);
    expect(productChoiceRows(productItem(undefined, 2))).toEqual([]);
    expect(productOrderCount(productOrder([productItem(AREA, 3)]))).toEqual({ count: "3 pieces", measure: "3 × 2.5 ft" });
    expect(productOrderCount(productOrder([productItem(TWO_PACKS, 2), productItem(REAM, 3)]))?.count).toBe("2 items");
  });
});
