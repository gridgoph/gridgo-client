import { defaultPrint } from "@/lib/express";
import {
  asksHowSoon,
  carriedFromExpressLine,
  expressCarry,
  expressPlanOf,
  howSoonHref,
  readHowSoonParams,
  regularTarget,
} from "@/lib/howSoon";
import type { ProductCategory } from "@/lib/productCategories";
import { reorderArtworkNote, reorderSheetNote } from "@/lib/reorder";

const FILE = { fileId: "f1", originalFilename: "a.pdf", detectedContentType: "application/pdf", state: "ready" } as never;

const TREE = [
  {
    code: "specialized_prototyping",
    name: "Specialized",
    bestFor: "",
    subcategories: [
      { code: "blueprint_cad_plotting", name: "Whiteprint", examples: "", productFamilyIds: [] },
      { code: "digital_blueprint_white_paper", name: "Digital Blueprint (Blue paper)", examples: "", productFamilyIds: [] },
    ],
  },
] as ProductCategory[];

describe("asksHowSoon", () => {
  it("asks only for plain document printing", () => {
    expect(asksHowSoon("document_publication", "document_printing")).toBe(true);
    expect(asksHowSoon("document_publication", "booklets")).toBe(false);
    expect(asksHowSoon("marketing_collateral", "flyers")).toBe(false);
  });
});

describe("howSoonHref / readHowSoonParams", () => {
  it("round-trips a plan card, and leaves out what is not set", () => {
    expect(howSoonHref()).toEqual({ pathname: "/request/how-soon", params: {} });
    const href = howSoonHref({ plan: "whiteprint", category: "specialized_prototyping", subcategory: "blueprint_cad_plotting" });
    expect(readHowSoonParams(href.params)).toEqual({
      plan: "whiteprint",
      target: { category: "specialized_prototyping", subcategory: "blueprint_cad_plotting" },
    });
    expect(readHowSoonParams({ plan: "nonsense" })).toEqual({ plan: null, target: null });
  });
});

describe("regularTarget", () => {
  it("is document printing for documents, the named card for a plan, else Blueprint & CAD plotting", () => {
    expect(regularTarget(null, TREE)).toEqual({ category: "document_publication", subcategory: "document_printing" });
    expect(regularTarget("blue_paper", TREE)).toEqual({ category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" });
    expect(regularTarget("whiteprint", TREE)).toEqual({ category: "specialized_prototyping", subcategory: "blueprint_cad_plotting" });
    expect(regularTarget("blue_ink", [])).toEqual({ category: "specialized_prototyping", subcategory: "blueprint_cad_plotting" });
  });
});

describe("expressCarry", () => {
  it("carries ready files, and paper and copies only when every file shares them", () => {
    const one = { ...defaultPrint(FILE), copies: 2, paper: "a4" as const };
    const carry = expressCarry([one, { ...one, fileId: "f2" }], [FILE, { ...(FILE as object), fileId: "f2", state: "uploading" } as never], TREE);
    expect(carry.target).toEqual({ category: "document_publication", subcategory: "document_printing" });
    expect(carry.files).toEqual([{ fileId: "f1", name: "a.pdf", contentType: "application/pdf" }]);
    expect(carry.answers).toMatchObject({ quantity: 2, pricingUnit: "per_page", options: [{ groupName: null, label: "A4" }] });

    const mixed = expressCarry([one, { ...one, copies: 5, paper: "long" }], [FILE], TREE);
    expect(mixed.answers).toMatchObject({ quantity: 1, options: [] });
  });

  it("leaves a file whose check failed behind", () => {
    const failed = { ...(FILE as object), artworkCheck: { status: "failed", code: "image_too_small" } } as never;
    expect(expressCarry([defaultPrint(FILE)], [failed], TREE).files).toEqual([]);
  });

  it("orders plans as the plan's own card, and never carries paper onto it", () => {
    const plan = { ...defaultPrint(FILE), product: "plans" as const, planType: "blue_paper" as const };
    const carry = expressCarry([plan], [FILE], TREE);
    expect(carry.target).toEqual({ category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" });
    expect(carry.answers.options).toEqual([]);
  });
});

describe("expressPlanOf", () => {
  it("is the one plan type, or null for documents or a mix", () => {
    const plan = { ...defaultPrint(FILE), product: "plans" as const, planType: "whiteprint" as const };
    expect(expressPlanOf([plan])).toBe("whiteprint");
    expect(expressPlanOf([plan, { ...plan, planType: "blue_ink" }])).toBeNull();
    expect(expressPlanOf([defaultPrint(FILE)])).toBeNull();
    expect(expressPlanOf([])).toBeNull();
  });
});

describe("carried notes", () => {
  it("says what came along and what is asked again", () => {
    expect(carriedFromExpressLine(1, false)).toBe(
      "Your file comes along to the Artwork step. Paper and copies carry over where the shop offers the same. Colour, sides and pages are asked again.",
    );
    expect(carriedFromExpressLine(3, true)).toBe(
      "Your 3 files come along to the Artwork step. Size and colour are asked again for the shop GRIDGO finds.",
    );
    expect(carriedFromExpressLine(0, false)).toBe("Paper and copies carry over where the shop offers the same. Colour, sides and pages are asked again.");
  });

  it("names Express rather than a past order on the sheet and the Artwork step", () => {
    expect(reorderSheetNote("express")).toBe("Filled in from your Express order. Check each choice before adding.");
    expect(reorderSheetNote()).toBe("Filled in from your past order. Check each choice before adding.");
    expect(reorderArtworkNote("Documents", ["a.pdf"], ["b.zip"], "express")).toBe(
      "a.pdf came from your Express order. Remove it to use a different file. Documents does not take b.zip from your Express order. Upload a file here instead.",
    );
  });
});
