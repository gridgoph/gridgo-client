import { choose, firstChoices, productSummary, selectionFor, selectionOf, snapshotOf, type Product } from "@/lib/previewProducts";
import { productChoiceRows, productOrderCount } from "@/lib/productionSpecs";
import { checkProductBrief, checkQuoteBrief, EMPTY_QUOTE_BRIEF } from "@/lib/quoteRequests";
import { productItem, productOrder } from "@/test/productFixtures";

function product(pricing: Product["pricing"]): Product {
  return {
    id: "listing", supplierId: "shop", categoryCode: "marketing_collateral", subcategoryCode: "flyers", custom: false, version: 4, name: "Print", description: "", formatCodes: ["pdf"],
    photos: [], clientFromPriceMinor: null, productionTime: { mode: "same_day" }, pricing,
    groups: [
      { kind: "spec", name: "Paper", options: [
        { id: "premium", name: "Premium", clientExtraMinor: 50 }, { id: "plain", name: "Plain", clientExtraMinor: 0 },
      ] },
      { kind: "addon", name: "Finish", options: [
        { id: "cut", name: "Trim", clientExtraMinor: 0 }, { id: "fold", name: "Fold", clientExtraMinor: 30 },
      ] },
    ],
  };
}

it("defaults to the included spec and no optional services, even free ones", () => {
  const item = product({ mode: "job", clientPriceMinor: 100 });
  const choices = firstChoices(item);
  expect(selectionFor(item, choices)).toEqual({ expectedVersion: 4, quantity: 1, rush: false, optionIds: ["plain"] });
  const [paper, finish] = item.groups;
  const ids = choose(choose(choose(choices.optionIds, finish, "cut"), paper, "premium"), finish, "fold");
  expect(ids).toEqual(["cut", "premium", "fold"]);
  expect(choose(ids, finish, "cut")).toEqual(["premium", "fold"]);
  for (const change of [{ optionIds: [] }, { optionIds: ["plain", "premium"] }, { optionIds: ["plain", "gone"] }, { rush: true }, { quantity: "2" }]) {
    expect(typeof selectionFor(item, { ...choices, ...change })).toBe("string");
  }
});

it("sends actual dimensions in thousandths, even below the minimum billed area", () => {
  const item = product({ mode: "area", minWidthMilli: 2000, minHeightMilli: 3000, printerMaxWidthFeet: 8, clientPriceMinor: 100 });
  const choices = { ...firstChoices(item), width: ".001", height: "2.501" };
  expect(selectionFor(item, choices)).toMatchObject({ widthMilli: 1, heightMilli: 2501 });
  for (const width of ["8.001", "0", "-1", "3.0001", "2e0", "", "NaN"]) {
    expect(typeof selectionFor(item, { ...choices, width })).toBe("string");
  }
  expect(typeof selectionFor(item, { ...choices, height: "10000" })).toBe("string");
});

it("preserves measured length and the shop's units", () => {
  const item = product({ mode: "length", unit: "metre", minLengthMilli: 1200, clientPriceMinor: 50 });
  expect(firstChoices(item).length).toBe("1.2");
  expect(selectionFor(item, { ...firstChoices(item), length: "0.253" })).toMatchObject({ lengthMilli: 253 });
  expect(productSummary({ productId: item.id, version: 1, name: item.name, mode: "length", quantity: 3, choices: [
    { group: "Finish", name: "Foil", id: "foil" },
  ], lengthMilli: 253, unit: "metre", rush: true })).toBe("3 · 0.253 m · Foil · Rush");
});

it("limits tiers and table cells to combinations the shop sells", () => {
  const tiered = product({ mode: "each", tiers: [{ minQty: 25, clientPriceMinor: 100 }] });
  expect(firstChoices(tiered).quantity).toBe("25");
  for (const quantity of ["24", "100001", "2.5", "1e3"]) {
    expect(typeof selectionFor(tiered, { ...firstChoices(tiered), quantity })).toBe("string");
  }
  const table = product({ mode: "table", cells: [{ id: "one", size: "A4", material: "Card", clientPriceMinor: 100 }] });
  expect(selectionFor(table, firstChoices(table))).toMatchObject({ cellId: "one" });
  expect(typeof selectionFor(table, { ...firstChoices(table), cellId: "other" })).toBe("string");
});

it("sends packs, custom units and quote quantities without multiplying them", () => {
  for (const item of [product({ mode: "pack", packQty: 12, clientPriceMinor: 250 }), product({ mode: "unit", unit: "roll", clientPriceMinor: 300 }), product({ mode: "ask" })]) {
    expect(selectionFor(item, { ...firstChoices(item), quantity: "2" })).toEqual({ expectedVersion: 4, quantity: 2, rush: false, optionIds: ["plain"] });
  }
  const draft = { ...EMPTY_QUOTE_BRIEF, use: "Window", size: "2 m", placement: "indoor" as const, referenceFileId: "ref", budget: "250.35" };
  expect(checkProductBrief(draft).brief).toEqual({ use: "Window", size: "2 m", quantity: 1, placement: "indoor", referenceFileIds: ["ref"], budgetMinor: 25035 });
  expect(checkQuoteBrief(draft).brief).toBeNull();
});

describe("a choice as GRIDGO saves it", () => {
  const saved = (item: Product, change: object) => {
    const selection = selectionFor(item, { ...firstChoices(item), ...change });
    if (typeof selection === "string") throw new Error(selection);
    return { selection, snapshot: snapshotOf(item, selection) };
  };
  const paper = { id: "plain", group: "Paper", name: "Plain" };

  // `extra` is what the server's configuredProduct adds for the same request.
  it.each([
    ["a size and material", { mode: "table", cells: [
      { id: "a4-card", size: "A4", material: "Card", clientPriceMinor: 100 }, { id: "a4-silk", size: "A4", material: "Silk", clientPriceMinor: 200 },
    ] }, { cellId: "a4-silk", quantity: "3" }, { cellId: "a4-silk", size: "A4", material: "Silk" }],
    ["an area", { mode: "area", minWidthMilli: 2000, minHeightMilli: 3000, printerMaxWidthFeet: 8, clientPriceMinor: 100 },
      { width: "3.5", height: "2.501", quantity: "2" }, { widthMilli: 3500, heightMilli: 2501, unit: "foot" }],
    ["a length", { mode: "length", unit: "metre", minLengthMilli: 1000, clientPriceMinor: 50 }, { length: "5.5" }, { lengthMilli: 5500, unit: "metre" }],
    ["a pack", { mode: "pack", packQty: 50, clientPriceMinor: 50 }, { quantity: "20" }, { packQty: 50 }],
    ["a shop's unit", { mode: "unit", unit: "ream", clientPriceMinor: 50 }, {}, { unit: "ream" }],
    ["pieces", { mode: "each", tiers: [{ minQty: 1, clientPriceMinor: 50 }] }, {}, {}],
    ["a whole job", { mode: "job", clientPriceMinor: 50 }, {}, {}],
    ["an ask", { mode: "ask" }, { quantity: "4" }, {}],
  ] as [string, Product["pricing"], object, object][])("sends %s again exactly", (_, pricing, change, extra) => {
    const { selection, snapshot } = saved(product(pricing), change);
    expect(snapshot).toEqual({ productId: "listing", version: 4, name: "Print", mode: pricing.mode, quantity: selection.quantity, choices: [paper], ...extra });
    expect(selectionOf(snapshot)).toEqual(selection);
  });

  it("keeps every option and rush", () => {
    const item = { ...product({ mode: "job", clientPriceMinor: 100 }), rush: { productionTime: { mode: "same_day" as const }, clientFeeMinor: 500 } };
    const { selection, snapshot } = saved(item, { optionIds: ["premium", "cut", "fold"], rush: true });
    expect(snapshot).toMatchObject({ rush: true, choices: [{ id: "premium" }, { id: "cut" }, { id: "fold" }] });
    expect(selectionOf(snapshot)).toEqual(selection);
  });

  it("says an area in feet", () => {
    const { snapshot } = saved(product({ mode: "area", minWidthMilli: 1000, minHeightMilli: 1000, printerMaxWidthFeet: 8, clientPriceMinor: 100 }), { width: "3", height: "2.5" });
    expect(productOrderCount(productOrder([productItem(snapshot, 1)]))).toEqual({ count: "1 piece", measure: "3 × 2.5 ft" });
    expect(productChoiceRows(productItem(snapshot, 1))).toEqual(expect.arrayContaining([{ label: "Width", value: "3 ft" }, { label: "Height", value: "2.5 ft" }]));
  });
});
