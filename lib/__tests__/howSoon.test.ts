import { defaultPrint } from "@/lib/express";
import {
  asksHowSoon,
  expressCarry,
  FILES_NOT_CARRIED,
  howSoonHref,
  ONE_FILE_CARRIED,
  readHowSoonParams,
  REGULAR_BLOCKED,
  regularSwitchBlocked,
  regularProduct,
  regularTarget,
} from "@/lib/howSoon";
import type { ProductCategory } from "@/lib/productCategories";
import { reorderArtworkNote } from "@/lib/reorder";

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

describe("regularProduct", () => {
  it("names the product, and flags GRIDGO's plotting product when no card names the plan", () => {
    expect(regularProduct("blue_paper", TREE)).toEqual({
      category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper", name: "Digital Blueprint (Blue paper)", fallback: false,
    });
    expect(regularProduct("blue_ink", TREE)).toEqual({
      category: "specialized_prototyping", subcategory: "blueprint_cad_plotting", name: "Whiteprint", fallback: true,
    });
  });
});

describe("expressCarry", () => {
  const base = { planPreset: null, planTarget: null };

  it("carries the one file of a one-file order, and no print choice", () => {
    const carry = expressCarry({ ...base, prints: [defaultPrint(FILE)], files: [FILE] }, TREE);
    expect(carry.target).toEqual({ category: "document_publication", subcategory: "document_printing" });
    expect(carry.file).toEqual({ fileId: "f1", name: "a.pdf", contentType: "application/pdf" });
    expect(carry.line).toBe(ONE_FILE_CARRIED);
  });

  it("carries nothing from an order with several files, and says the files are added again", () => {
    const second = { ...(FILE as object), fileId: "f2" } as never;
    const carry = expressCarry({ ...base, prints: [defaultPrint(FILE), defaultPrint(second)], files: [FILE, second] }, TREE);
    expect(carry.file).toBeNull();
    expect(carry.line).toBe(FILES_NOT_CARRIED);
  });

  it("leaves a file whose check failed behind", () => {
    const failed = { ...(FILE as object), artworkCheck: { status: "failed", code: "image_too_small" } } as never;
    expect(expressCarry({ ...base, prints: [defaultPrint(FILE)], files: [failed] }, TREE).file).toBeNull();
  });

  it("orders the plan card Express was opened from while the plan type is the same", () => {
    const plan = { ...defaultPrint(FILE), product: "plans" as const, planType: "blue_paper" as const };
    const card = { category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" };
    expect(expressCarry({ prints: [plan], files: [FILE], planPreset: "blue_paper", planTarget: card }, []).target).toEqual(card);
    // The client switched plan type in Express: that type's own card.
    const whiteprint = { ...plan, planType: "whiteprint" as const };
    expect(expressCarry({ prints: [whiteprint], files: [FILE], planPreset: "blue_paper", planTarget: card }, TREE).target).toEqual({
      category: "specialized_prototyping", subcategory: "blueprint_cad_plotting",
    });
  });

  it("says when plans fall back to GRIDGO's plotting product", () => {
    const plan = { ...defaultPrint(FILE), product: "plans" as const, planType: "blue_ink" as const };
    expect(expressCarry({ ...base, prints: [plan], files: [FILE] }, TREE).line).toBe(
      `Your plans will be ordered as Whiteprint. ${ONE_FILE_CARRIED}`,
    );
  });

  it("starts the first product of a mixed order and says which", () => {
    const second = { ...(FILE as object), fileId: "f2" } as never;
    const plan = { ...defaultPrint(second), product: "plans" as const, planType: "blue_paper" as const };
    const carry = expressCarry({ ...base, prints: [defaultPrint(FILE), plan], files: [FILE, second] }, TREE);
    expect(carry.target).toEqual({ category: "document_publication", subcategory: "document_printing" });
    expect(carry.line).toBe(`This order is for Document printing. Start another order for the rest. ${FILES_NOT_CARRIED}`);
  });
});

describe("carried notes", () => {
  it("names Express on the Artwork step, and a file that could not be added", () => {
    expect(reorderArtworkNote("Documents", ["a.pdf"], ["b.zip"], "express")).toBe(
      "a.pdf came from your Express order. Remove it to use a different file. Documents does not take b.zip from your Express order. Upload a file here instead.",
    );
    expect(reorderArtworkNote("Documents", [], [], "express", ["c.pdf"])).toBe("c.pdf from your Express order could not be added. Upload it here.");
  });
});

describe("regularSwitchBlocked", () => {
  const base = { asking: null, askSends: {}, checkouts: {} };
  it("is free with nothing pending, and closed while any attempt is out or unknown", () => {
    expect(regularSwitchBlocked(base)).toBeNull();
    expect(regularSwitchBlocked({ ...base, asking: "shop_1" })).toBe(REGULAR_BLOCKED);
    expect(regularSwitchBlocked({ ...base, askSends: { k: {} } })).toBe(REGULAR_BLOCKED);
    expect(regularSwitchBlocked({ ...base, checkouts: { a: { at: 0, open: false } } })).toBe(REGULAR_BLOCKED);
  });
});
