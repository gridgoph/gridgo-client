import type { StoredFile } from "@/lib/api";
import { choicesKey, defaultPrint, defaultPrintV2, expressWarnings, filePlanSize, type ExpressPrint } from "@/lib/express";
import {
  colourHelp,
  reviewInk,
  countsLine,
  geometryKey,
  measuredColourPages,
  normalColourPages,
  orderProduct,
  pageListText,
  pageViews,
  parsePageList,
  planHelp,
  planSizeWords,
  previewFile,
  printsLandscape,
  specKey,
  tierCounts,
  togglePage,
} from "@/lib/expressPreview";
import { mapDetail, mapTitle, orderLine, shopPricedWhat } from "@/lib/printerMap";
import { usesShopPrices } from "@/lib/whoPrints";

function file(detected: Partial<NonNullable<StoredFile["detected"]>> = {}): StoredFile {
  return {
    fileId: "file_1",
    originalFilename: "Sample-Report.pdf",
    state: "ready",
    detectedContentType: "application/pdf",
    detected: { pageCount: 12, pageSize: "A4", widthMilli: 210000, heightMilli: 297000, ...detected },
  } as StoredFile;
}

const print = (change: Partial<ExpressPrint> = {}): ExpressPrint => ({ ...defaultPrint(file()), ...change });

// Twelve pages as the report shows them: 5 and 12 light, 8 full, the rest B&W.
const PAGES = Array.from({ length: 12 }, (_, index) => {
  const page = index + 1;
  const bps = page === 8 ? 6000 : page === 5 || page === 12 ? 900 : 0;
  return { page, strongColourBps: bps };
});

describe("the request each file sends", () => {
  it("sends documents under the per-page contract, without the whole-file colour", () => {
    expect(previewFile(print({ colourMode: "choose", colourPages: "8, 12, ", orientation: "landscape" }), "a".repeat(64))).toEqual({
      fileId: "file_1",
      copies: 1,
      printVersion: 2,
      layout: "fit_to_paper",
      acceptedWarnings: [],
      previewKey: "a".repeat(64),
      paper: "a4",
      colourMode: "choose",
      colourPages: "8, 12",
      orientation: "landscape",
      sides: "one",
    });
  });

  it("sends colour pages only with Choose", () => {
    expect(previewFile(print({ colourMode: "auto", colourPages: "3" })).colourPages).toBeUndefined();
    expect(previewFile(print({ colourMode: "all_bw" })).colour).toBeUndefined();
  });

  it("sends plans at the exact size, one side, the chosen orientation and their ink", () => {
    const plan = print({ product: "plans", planType: "blue_paper", planSize: "24x36", planColour: "colour", sides: "two", orientation: "portrait" });
    expect(previewFile(plan)).toMatchObject({ paper: "24x36", planType: "blue_paper", colour: "blue", sides: "one", orientation: "portrait" });
    // gridgo-client#512: a plan turns like a document, and a turned plan is prepared again.
    const landscape = { ...plan, orientation: "landscape" as const };
    expect(previewFile(landscape).orientation).toBe("landscape");
    expect(previewFile({ ...plan, orientation: "auto" }).orientation).toBe("auto");
    expect(specKey(landscape)).not.toBe(specKey(plan));
    expect(previewFile({ ...plan, planType: "whiteprint" }).colour).toBe("colour");
    expect(orderProduct([plan])).toBe("plans");
    expect(orderProduct([print()])).toBe("documents");
  });

  it("binds a prepared result to every choice that changes it, and not to copies or the note", () => {
    expect(specKey(print({ copies: 3, note: "keep together" }))).toBe(specKey(print()));
    expect(specKey(print({ colourMode: "all_bw" }))).not.toBe(specKey(print()));
    expect(specKey(print({ orientation: "landscape" }))).not.toBe(specKey(print()));
    // The measured colour does not depend on the colour mode.
    expect(geometryKey(print({ colourMode: "choose", colourPages: "8" }))).toBe(geometryKey(print()));
    expect(geometryKey(print({ layout: "actual_size_centered" }))).not.toBe(geometryKey(print()));
  });

  it("clears the Looks right tick when the colour choice moves", () => {
    const key = (change: Partial<ExpressPrint>) => choicesKey({ prints: [print(change)], supplierId: null, fulfilment: "pickup", dropoff: null });
    expect(key({ colourMode: "choose", colourPages: "8" })).not.toBe(key({ colourMode: "choose", colourPages: "8, 12" }));
    expect(key({ colourMode: "auto", colourPages: "8" })).toBe(key({ colourMode: "auto", colourPages: "" }));
  });

  it("asks the client to pick the shop for Plans, as for A3", () => {
    expect(usesShopPrices([print({ product: "plans" })])).toBe(true);
    expect(usesShopPrices([print()])).toBe(false);
  });
});

describe("the colour on every page", () => {
  it("prices each page by its measured tier under Auto", () => {
    const views = pageViews(PAGES, print(), 2500);
    expect(tierCounts(views)).toEqual({ bw: 9, light: 2, full: 1 });
    expect(countsLine(tierCounts(views))).toBe("9 B&W · 2 light colour · 1 full colour");
  });

  it("uses the platform's Light limit", () => {
    expect(tierCounts(pageViews(PAGES, print(), 500))).toEqual({ bw: 9, light: 0, full: 3 });
  });

  it("prints every page B&W under All B&W", () => {
    expect(tierCounts(pageViews(PAGES, print({ colourMode: "all_bw" }), 2500))).toEqual({ bw: 12, light: 0, full: 0 });
  });

  it("prints only the chosen pages in colour, at their measured tier, and marks what the client changed", () => {
    const views = pageViews(PAGES, print({ colourMode: "choose", colourPages: "8, 12" }), 2500);
    expect(tierCounts(views)).toEqual({ bw: 10, light: 1, full: 1 });
    expect(views.filter((view) => view.youSet).map((view) => view.page)).toEqual([5]);
  });

  it("keeps a chosen page with no strong colour B&W, as GRIDGO prices it", () => {
    const views = pageViews(PAGES, print({ colourMode: "choose", colourPages: "1, 8" }), 2500);
    expect(views[0]).toMatchObject({ chosen: true, tier: "bw", youSet: false });
  });

  it("opens Choose where Auto is", () => {
    expect(measuredColourPages(pageViews(PAGES, print(), 2500))).toBe("5, 8, 12");
  });
});

describe("the colour pages box", () => {
  it("reads page lists and ranges, and refuses what is not one", () => {
    expect(parsePageList("8, 12", 12)).toEqual([8, 12]);
    expect(parsePageList("2-4, 3", 12)).toEqual([2, 3, 4]);
    expect(parsePageList("", 12)).toEqual([]);
    expect(parsePageList("8,", 12)).toEqual([8]);
    expect(parsePageList("13", 12)).toBeNull();
    expect(parsePageList("4-2", 12)).toBeNull();
    expect(parsePageList("eight", 12)).toBeNull();
  });

  it("writes tapped pages back in the shortest form", () => {
    expect(pageListText([12, 8, 2, 3, 4])).toBe("2-4, 8, 12");
    expect(togglePage("8, 12", 5, 12, true)).toBe("5, 8, 12");
    expect(togglePage("5, 8, 12", 5, 12, false)).toBe("8, 12");
    expect(normalColourPages(" 8, 12, ")).toBe("8, 12");
  });
});

describe("Plans and orientation", () => {
  it("opens a plan-sized drawing as Plans and says so", () => {
    const plan = file({ pageCount: 1, pageSize: null, widthMilli: 609600, heightMilli: 914400 });
    expect(filePlanSize(plan.detected)).toBe("24x36");
    expect(defaultPrintV2(plan)).toMatchObject({ product: "plans", planSize: "24x36", switchedToPlans: true });
    expect(defaultPrintV2(file()).product).toBe("documents");
    expect(planSizeWords("24x36")).toBe("24 × 36 in");
  });

  // gridgo-client#516: Plans warn about the file's size like Documents do.
  it("warns about a document-sized file on a plan size, with Keep only", () => {
    const legal = file({ pageCount: 1, pageSize: "Legal", widthMilli: 215900, heightMilli: 355600 });
    expect(expressWarnings(legal, defaultPrint(legal)).map((warning) => warning.message)).toEqual(["File is Legal, printing on A4"]);
    expect(expressWarnings(legal, { ...defaultPrint(legal), product: "plans" })).toEqual([
      { code: "paper_size_mismatch", message: "File is Legal, printing on 24×36 in", fix: null },
    ]);
  });

  it("follows each page's own shape on Auto and forces it otherwise", () => {
    const wide = { widthMilli: 297000, heightMilli: 210000 };
    expect(printsLandscape("auto", wide)).toBe(true);
    expect(printsLandscape("portrait", wide)).toBe(false);
    expect(printsLandscape("landscape", null)).toBe(true);
  });

  it("reviews original page numbers, empty selections and legacy whole-file colour", () => {
    const chosen = print({ colour: "bw", pageRange: "1, 3", colourMode: "choose", colourPages: "3" });
    expect(reviewInk(chosen, true)).toBe("Colour on page 3");
    expect(reviewInk({ ...chosen, colourPages: "1, 3" }, true)).toBe("Colour on pages 1, 3");
    expect(reviewInk({ ...chosen, colourPages: "" }, true)).toBe("B&W");
    expect(reviewInk(chosen, false)).toBe("B&W");
  });

  it("shows the actual detected rate and one-sided plan rules", () => {
    const one = pageViews([{ page: 1, strongColourBps: 0 }], print(), 2500);
    expect(colourHelp(print(), one)).toBe(
      "B&W rate · based on your file",
    );
    expect(planHelp({ planType: "blue_paper" })).toBe("Plans always print on one side. Every colour in your file prints as blue.");
    expect(planHelp({ planType: "whiteprint" })).toBe("Plans always print on one side. Colour is checked against your file.");
  });
});

describe("the map's order line under the per-page flow", () => {
  it("says the colour mode, or the plan's size and type, instead of a whole-file colour", () => {
    expect(orderLine([print()], 12, false, true)).toBe("12 pages · A4 · Colour by page");
    expect(orderLine([print({ colourMode: "all_bw" })], 12, false, true)).toBe("12 pages · A4 · B&W");
    const plan = print({ product: "plans", planType: "blue_paper", planSize: "24x36" });
    expect(orderLine([plan], 1, true, true)).toBe("1 page · 24×36 in · Blue paper");
    // A released app's whole-file line is unchanged.
    expect(orderLine([print()], 12, false)).toBe("12 pages · A4 · B&W");
  });

  it("names plans, not A3, as what each shop prices", () => {
    const plan = print({ product: "plans" });
    expect(shopPricedWhat([plan])).toBe("plans");
    expect(shopPricedWhat([print({ paper: "a3" })])).toBe("A3");
    expect(shopPricedWhat([plan, print({ paper: "a3" })])).toBe("A3 and plans");
    expect(mapTitle(3, "pickup", true, "plans")).toBe("3 shops print plans · prices are your total");
    expect(mapDetail({ hasHome: false, order: "1 page · 24×36 in · Whiteprint", fulfilment: "pickup", placeLabel: null, shopPrices: true, feeWords: null, revealedOn: "accept", what: "plans" })).toBe(
      "1 page · 24×36 in · Whiteprint. Each shop sets its own plans price.",
    );
  });
});
