import {
  clientStartingPriceLine,
  isAddProductsListing,
  listingSummaryLine,
  minimumOrderNote,
  minimumTag,
  quantityLine,
  startingPriceLine,
  unitLine,
} from "@/lib/listing";
import {
  availableAxisChoices,
  axisSelectionFromOption,
  EMPTY_AXIS_SELECTION,
  pickTableAxis,
  resolveTableOption,
  sanitizeAxisSelection,
  tableChoiceModel,
} from "@/lib/tableChoices";
import { docsRows } from "@/lib/docsPage";
import { featuredPrintsFrom } from "@/lib/homeSamples";
import { DOCS_CATEGORY, docsBoard } from "@/test/docsPageFixtures";
import {
  BUSINESS_CARDS,
  CUSTOM_PACK_UNIT,
  CUSTOM_SINGLE_UNIT,
  DOCS_PAGE,
  FLYERS_MIN_200,
  FLYERS_PARTIAL,
  FLYERS_PER_PIECE,
  ID_PHOTOS,
  LEGACY_FLYERS,
  OLD_SERVER_LISTING,
  RENAMED_ROWS,
  SHIRTS_DOZEN,
  SHIRTS_PER_SHIRT,
  STICKERS_EXTRA,
} from "@/test/addProductsFixtures";

describe("Add products unit lines", () => {
  it("formats unitLine for page, pack of 100, box of 100, set, shirt, sheet, piece, dozen and custom units", () => {
    expect(unitLine(DOCS_PAGE)).toBe("per page");
    expect(unitLine(FLYERS_PARTIAL)).toBe("per pack of 100");
    expect(unitLine(BUSINESS_CARDS)).toBe("per box of 100");
    expect(unitLine(ID_PHOTOS)).toBe("per set");
    expect(unitLine(SHIRTS_PER_SHIRT)).toBe("per shirt");
    expect(unitLine(STICKERS_EXTRA)).toBe("per sheet");
    expect(unitLine(FLYERS_PER_PIECE)).toBe("per piece");
    expect(unitLine(SHIRTS_DOZEN)).toBe("per dozen");
    expect(unitLine(CUSTOM_PACK_UNIT)).toBe("per ream of 500");
    expect(unitLine(CUSTOM_SINGLE_UNIT)).toBe("per roll");
  });

  it("carries the unit name onto starting price lines using GRIDGO client figures", () => {
    expect(clientStartingPriceLine(FLYERS_PARTIAL)).toBe("From ₱330.00 per pack of 100");
    expect(clientStartingPriceLine(ID_PHOTOS)).toBe("From ₱55.00 per set");
    expect(clientStartingPriceLine(SHIRTS_PER_SHIRT)).toBe("From ₱275.00 per shirt");
    expect(clientStartingPriceLine(DOCS_PAGE)).toBe("From ₱3.30 per page");
    expect(clientStartingPriceLine(CUSTOM_PACK_UNIT)).toBe("From ₱1,320.00 per ream of 500");
    expect(startingPriceLine(CUSTOM_SINGLE_UNIT, 1000)).toBe("From ₱275.00 per roll");
  });

  it("counts quantities in the listing's own unit and shows pieces for packages", () => {
    expect(quantityLine(FLYERS_PARTIAL, 1)).toBe("1 pack · 100 pieces");
    expect(quantityLine(FLYERS_MIN_200, 2)).toBe("2 packs · 200 pieces");
    expect(quantityLine(BUSINESS_CARDS, 2)).toBe("2 boxes · 200 pieces");
    expect(quantityLine(SHIRTS_DOZEN, 3)).toBe("3 dozen · 36 pieces");
    expect(quantityLine(CUSTOM_PACK_UNIT, 2)).toBe("2 reams · 1000 pieces");
    expect(quantityLine(ID_PHOTOS, 1)).toBe("1 set");
    expect(quantityLine(ID_PHOTOS, 3)).toBe("3 sets");
    expect(quantityLine(SHIRTS_PER_SHIRT, 12)).toBe("12 shirts");
    expect(quantityLine(STICKERS_EXTRA, 4)).toBe("4 sheets");
    expect(quantityLine(CUSTOM_SINGLE_UNIT, 2)).toBe("2 rolls");
  });

  it("leaves legacy listings and old-server payloads completely unchanged", () => {
    expect(isAddProductsListing(LEGACY_FLYERS)).toBe(false);
    expect(isAddProductsListing(OLD_SERVER_LISTING)).toBe(false);
    expect(unitLine(LEGACY_FLYERS)).toBe("per pack of 100");
    expect(unitLine(OLD_SERVER_LISTING)).toBe("each");
    expect(quantityLine(LEGACY_FLYERS, 2)).toBe("2 packs · 200 pieces");
    expect(quantityLine(OLD_SERVER_LISTING, 5)).toBe("5 pieces");
    expect(clientStartingPriceLine(OLD_SERVER_LISTING, 1000)).toBe("From ₱440.00 each");
  });
});

describe("Minimum in pieces and combined CEO summary line", () => {
  it("reads minimum strictly from the server's minimumOrderPieces field", () => {
    expect(minimumTag(FLYERS_PARTIAL)).toBe("min 100");
    expect(minimumTag(FLYERS_MIN_200)).toBe("min 200");
    expect(minimumTag(BUSINESS_CARDS)).toBe("min 100");
    expect(minimumTag(SHIRTS_DOZEN)).toBe("min 36");
    expect(minimumTag(SHIRTS_PER_SHIRT)).toBe("min 12");
    expect(minimumTag(CUSTOM_PACK_UNIT)).toBe("min 500");
    // A minimum of 1 or null omits the min tag.
    expect(minimumTag(STICKERS_EXTRA)).toBeNull();
    expect(minimumTag(ID_PHOTOS)).toBeNull();
    expect(minimumTag(LEGACY_FLYERS)).toBeNull();
    expect(minimumTag(OLD_SERVER_LISTING)).toBeNull();
  });

  it("explains the minimum in pieces alongside ordered units for Add products listings only", () => {
    expect(minimumOrderNote(FLYERS_PARTIAL)).toBe("Minimum order: 100 pieces (1 pack).");
    expect(minimumOrderNote(FLYERS_MIN_200)).toBe("Minimum order: 200 pieces (2 packs).");
    expect(minimumOrderNote(BUSINESS_CARDS)).toBe("Minimum order: 100 pieces (1 box).");
    expect(minimumOrderNote(SHIRTS_DOZEN)).toBe("Minimum order: 36 pieces (3 dozen).");
    expect(minimumOrderNote(SHIRTS_PER_SHIRT)).toBe("Minimum order: 12 shirts.");
    expect(minimumOrderNote(FLYERS_PER_PIECE)).toBe("Minimum order: 100 pieces.");
    expect(minimumOrderNote(STICKERS_EXTRA)).toBeNull();
    expect(minimumOrderNote(ID_PHOTOS)).toBeNull();
    expect(minimumOrderNote(LEGACY_FLYERS)).toBeNull();
  });

  it("builds the combined summary line the CEO chose: unit, minimum and time together", () => {
    expect(listingSummaryLine(FLYERS_PARTIAL)).toBe("per 100 · min 100 · 2–3 days");
    expect(listingSummaryLine(FLYERS_MIN_200)).toBe("per 100 · min 200 · 2–3 days");
    expect(listingSummaryLine(BUSINESS_CARDS)).toBe("per 100 · min 100 · 2–3 days");
    expect(listingSummaryLine(FLYERS_PER_PIECE)).toBe("per piece · min 100 · 2–3 days");
    expect(listingSummaryLine(ID_PHOTOS)).toBe("per set · same day");
    expect(listingSummaryLine(STICKERS_EXTRA)).toBe("per sheet · next day");
    expect(listingSummaryLine(SHIRTS_PER_SHIRT)).toBe("per shirt · min 12 · 4–7 days");
    expect(listingSummaryLine({ ...SHIRTS_PER_SHIRT, minimumOrderPieces: 1 })).toBe(
      "per shirt · 4–7 days",
    );
    expect(listingSummaryLine(SHIRTS_DOZEN)).toBe("per dozen · min 36 · 4–7 days");
    expect(listingSummaryLine(CUSTOM_PACK_UNIT)).toBe("per ream of 500 · min 500 · 2–3 days");
    expect(listingSummaryLine(LEGACY_FLYERS)).toBeNull();
    expect(listingSummaryLine(OLD_SERVER_LISTING)).toBeNull();
  });
});

describe("Table-axis choices (row × column × optional extraAxis)", () => {
  it("recognises table-backed groups and ignores legacy groups", () => {
    expect(tableChoiceModel(FLYERS_PARTIAL, FLYERS_PARTIAL.optionGroups[0])).not.toBeNull();
    expect(tableChoiceModel(STICKERS_EXTRA, STICKERS_EXTRA.optionGroups[0])?.hasExtra).toBe(true);
    expect(tableChoiceModel(LEGACY_FLYERS, LEGACY_FLYERS.optionGroups[0])).toBeNull();
    expect(tableChoiceModel(OLD_SERVER_LISTING, OLD_SERVER_LISTING.optionGroups[0])).toBeNull();
    // Without table metadata (e.g. partial listing before full read), falls back cleanly.
    expect(tableChoiceModel({ ...FLYERS_PARTIAL, table: null }, FLYERS_PARTIAL.optionGroups[0])).toBeNull();
  });

  it("offers only priced rows and columns, filters in both directions, and resolves exact server prices", () => {
    const model = tableChoiceModel(FLYERS_PARTIAL, FLYERS_PARTIAL.optionGroups[0])!;

    // At rest: Short is unpriced and never offered.
    const rows = availableAxisChoices(model, FLYERS_PARTIAL, EMPTY_AXIS_SELECTION, "row", 1000);
    expect(rows.map((r) => r.key)).toEqual(["a6", "a5", "a4"]);
    expect(rows.map((r) => r.priceMinMinor)).toEqual([33000, 71500, 99000]);

    const cols = availableAxisChoices(model, FLYERS_PARTIAL, EMPTY_AXIS_SELECTION, "column", 1000);
    expect(cols.map((c) => c.key)).toEqual(["one_side", "two_sides"]);

    // Pick row A5 -> only Two sides is priced for A5.
    const afterRow = pickTableAxis(model, EMPTY_AXIS_SELECTION, "row", "a5");
    expect(afterRow.optionId).toBeNull();
    const colsForA5 = availableAxisChoices(model, FLYERS_PARTIAL, afterRow.next, "column", 1000);
    expect(colsForA5.map((c) => c.key)).toEqual(["two_sides"]);
    expect(colsForA5[0].priceMinMinor).toBe(71500);

    // Pick Two sides -> resolves exact server option sco_3 (A5 / Two sides).
    const afterPair = pickTableAxis(model, afterRow.next, "column", "two_sides");
    expect(afterPair.optionId).toBe("sco_3");
    expect(resolveTableOption(model, afterPair.next)?.id).toBe("sco_3");

    // Switching row to A4 clears incompatible Two sides instead of trapping the user.
    const afterSwitchRow = pickTableAxis(model, afterPair.next, "row", "a4");
    expect(afterSwitchRow.next.column).toBeNull();
    expect(afterSwitchRow.optionId).toBeNull();
    expect(availableAxisChoices(model, FLYERS_PARTIAL, afterSwitchRow.next, "column", 1000).map((c) => c.key)).toEqual([
      "one_side",
    ]);

    // Reverse: pick Two sides from rest -> only A5 is offered.
    const afterColFirst = pickTableAxis(model, EMPTY_AXIS_SELECTION, "column", "two_sides");
    expect(availableAxisChoices(model, FLYERS_PARTIAL, afterColFirst.next, "row", 1000).map((r) => r.key)).toEqual([
      "a5",
    ]);
  });

  it("handles an extra axis (Stickers sheet size) and excludes unpriced materials and pairs", () => {
    const model = tableChoiceModel(STICKERS_EXTRA, STICKERS_EXTRA.optionGroups[0])!;
    expect(model.extraHeader).toBe("Sheet size");

    // Glossy paper and Clear have zero priced boxes and are never offered.
    expect(
      availableAxisChoices(model, STICKERS_EXTRA, EMPTY_AXIS_SELECTION, "row", 1000).map((r) => r.key),
    ).toEqual(["matte_paper", "vinyl"]);
    expect(
      availableAxisChoices(model, STICKERS_EXTRA, EMPTY_AXIS_SELECTION, "extra", 1000).map((e) => e.key),
    ).toEqual(["a4", "a3"]);

    // Picking A3 limits row to Vinyl and column to Die cut.
    const pickedA3 = pickTableAxis(model, EMPTY_AXIS_SELECTION, "extra", "a3");
    expect(availableAxisChoices(model, STICKERS_EXTRA, pickedA3.next, "row", 1000).map((r) => r.key)).toEqual([
      "vinyl",
    ]);
    expect(availableAxisChoices(model, STICKERS_EXTRA, pickedA3.next, "column", 1000).map((c) => c.key)).toEqual([
      "die_cut",
    ]);
    const pickedVinyl = pickTableAxis(model, pickedA3.next, "row", "vinyl");
    const pickedDieCut = pickTableAxis(model, pickedVinyl.next, "column", "die_cut");
    expect(pickedDieCut.optionId).toBe("sco_st_3");
  });

  it("shows renamed rows with the shop's name and the type, and disambiguates repeated labels", () => {
    const model = tableChoiceModel(RENAMED_ROWS, RENAMED_ROWS.optionGroups[0])!;
    const rows = availableAxisChoices(model, RENAMED_ROWS, EMPTY_AXIS_SELECTION, "row", 1000);
    expect(rows.map((r) => r.label)).toEqual(["Whiteprint (B&W lines)", "Blueprint (Blue paper)"]);
  });

  it("restores axis selection from an existing option id (editing / reorder)", () => {
    const model = tableChoiceModel(STICKERS_EXTRA, STICKERS_EXTRA.optionGroups[0])!;
    const restored = axisSelectionFromOption(model, "sco_st_2");
    expect(restored).toMatchObject({ row: "matte_paper", column: "kiss_cut", extra: "a4" });
    expect(resolveTableOption(model, restored)?.id).toBe("sco_st_2");
  });

  it("drops stale held axis picks when a live refresh removes that box", () => {
    const shrunk = {
      ...FLYERS_PARTIAL,
      optionGroups: [
        {
          ...FLYERS_PARTIAL.optionGroups[0],
          options: FLYERS_PARTIAL.optionGroups[0].options.filter((o) => o.id !== "sco_3"),
        },
      ],
    };
    const model = tableChoiceModel(shrunk, shrunk.optionGroups[0])!;
    const clean = sanitizeAxisSelection(model, {
      row: "a5",
      column: null,
      extra: null,
      order: ["row"],
    });
    expect(clean).toEqual(EMPTY_AXIS_SELECTION);
    expect(availableAxisChoices(model, shrunk, clean, "column", 1000).map((c) => c.key)).toEqual([
      "one_side",
    ]);
  });

  it("preserves server unitName on Docs rows and featured prints when present", () => {
    const rows = docsRows(DOCS_CATEGORY, [docsBoard("user_shop_a", [ID_PHOTOS])]);
    expect(rows.find((row) => row.code === "id_photos")?.unit).toBe("per set");

    const parsed = featuredPrintsFrom({
      items: [
        {
          id: ID_PHOTOS.id,
          name: ID_PHOTOS.name,
          categoryCode: ID_PHOTOS.categoryCode,
          subcategoryCode: ID_PHOTOS.subcategoryCode,
          clientFromPriceMinor: 5500,
          pricingUnit: "per_unit",
          packageQty: null,
          measureUnit: null,
          minimumOrderQuantity: null,
          unitName: "set",
          photos: [],
        },
        {
          id: LEGACY_FLYERS.id,
          name: LEGACY_FLYERS.name,
          categoryCode: LEGACY_FLYERS.categoryCode,
          subcategoryCode: LEGACY_FLYERS.subcategoryCode,
          clientFromPriceMinor: 44000,
          pricingUnit: "per_package",
          packageQty: 100,
          measureUnit: null,
          minimumOrderQuantity: 2,
          photos: [],
        },
      ],
    });
    expect(parsed[0].unitName).toBe("set");
    expect(parsed[1].unitName).toBeUndefined();
  });
});
