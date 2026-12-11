import type { StoredFile } from "@/lib/api";
import {
  canTickLooksRight,
  changePrint,
  chooseA3Paper,
  defaultPrint,
  defaultPrintV2,
  expressWarnings,
  fileA3Kind,
  needsA3Choice,
  openWarnings,
} from "@/lib/express";
import { a3ButtonPrice, a3PaperVariants, a3QuestionLine } from "@/lib/expressA3";

function doc(
  overrides: Partial<StoredFile> = {},
  detected: Partial<NonNullable<StoredFile["detected"]>> = {},
): StoredFile {
  return {
    fileId: "file_1",
    purpose: "artwork",
    originalFilename: "deck.pdf",
    declaredContentType: "application/pdf",
    detectedContentType: "application/pdf",
    size: 420_000,
    ownerId: "client_1",
    state: "ready",
    createdAt: "2026-12-11T00:00:00.000Z",
    readyAt: "2026-12-11T00:00:00.000Z",
    references: [],
    detected: {
      kind: "pdf",
      pageCount: 10,
      pixelWidth: null,
      pixelHeight: null,
      dpi: null,
      measureUnit: "mm",
      widthMilli: 297_000,
      heightMilli: 420_000,
      pageSize: "A3",
      orientation: "portrait",
      colorMode: "grayscale",
      ...detected,
    },
    ...overrides,
  };
}

describe("A3 file detection (gridgo-client#601)", () => {
  it("recognises an A3 document in portrait, landscape, or measured size", () => {
    expect(fileA3Kind(doc().detected)).toBe("all");
    expect(fileA3Kind(doc({}, { pageSize: "A3", widthMilli: 420_000, heightMilli: 297_000, orientation: "landscape" }).detected)).toBe("all");
    expect(fileA3Kind(doc({}, { pageSize: null, widthMilli: 297_000, heightMilli: 420_000 }).detected)).toBe("all");
  });

  it("recognises a mixed PDF with some A3 pages whether page 1 is A4 or A3", () => {
    const page1A4 = doc({}, {
      pageSize: "A4",
      widthMilli: 210_000,
      heightMilli: 297_000,
      pageEnvelope: { shortSideMilli: 297_000, longSideMilli: 420_000, mixed: true },
    });
    const page1A3 = doc({}, {
      pageSize: "A3",
      widthMilli: 297_000,
      heightMilli: 420_000,
      pageEnvelope: { shortSideMilli: 297_000, longSideMilli: 420_000, mixed: true },
    });
    expect(fileA3Kind(page1A4.detected)).toBe("mixed");
    expect(fileA3Kind(page1A3.detected)).toBe("mixed");
  });

  it("leaves A4, Letter, Long, Legal and plan-sized files alone", () => {
    expect(fileA3Kind(doc({}, { pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 }).detected)).toBeNull();
    expect(
      fileA3Kind(
        doc({}, {
          pageSize: "A4",
          widthMilli: 210_000,
          heightMilli: 297_000,
          pageEnvelope: { shortSideMilli: 210_000, longSideMilli: 297_000, mixed: false },
        }).detected,
      ),
    ).toBeNull();
    expect(fileA3Kind(doc({}, { pageSize: "Letter", widthMilli: 215_900, heightMilli: 279_400 }).detected)).toBeNull();
    expect(fileA3Kind(doc({}, { pageSize: "Legal", widthMilli: 215_900, heightMilli: 355_600 }).detected)).toBeNull();
    expect(fileA3Kind(doc({}, { pageSize: null, widthMilli: 420_000, heightMilli: 594_000 }).detected)).toBeNull();
    expect(fileA3Kind(doc({}, { pageSize: null, widthMilli: 609_600, heightMilli: 914_400 }).detected)).toBeNull();
  });
});

describe("A3 choice state, warnings and Looks right", () => {
  it("requires a choice on Express Documents for A3 and mixed files, never for A4 or Plans", () => {
    const a3 = doc();
    const a4 = doc({}, { pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 });
    const mixed = doc({}, {
      pageSize: "A4",
      widthMilli: 210_000,
      heightMilli: 297_000,
      pageEnvelope: { shortSideMilli: 297_000, longSideMilli: 420_000, mixed: true },
    });

    expect(needsA3Choice(a3, defaultPrintV2(a3))).toBe(true);
    expect(needsA3Choice(mixed, defaultPrintV2(mixed))).toBe(true);
    expect(needsA3Choice(a4, defaultPrintV2(a4))).toBe(false);
    expect(needsA3Choice(a3, { ...defaultPrintV2(a3), product: "plans" })).toBe(false);
    expect(needsA3Choice(a3, defaultPrintV2(a3), false)).toBe(false);

    // Before choosing, Looks right is held for both all-A3 and mixed (even when page 1 is A4).
    expect(canTickLooksRight([a3], [defaultPrintV2(a3)])).toBe(false);
    expect(canTickLooksRight([mixed], [defaultPrintV2(mixed)])).toBe(false);
    expect(canTickLooksRight([a4], [defaultPrintV2(a4)])).toBe(true);
  });

  it("sets A3 with no paper mismatch warning when Print on A3 is chosen", () => {
    const a3 = doc();
    const chosen = chooseA3Paper(a3, defaultPrintV2(a3), "a3");
    expect(chosen.paper).toBe("a3");
    expect(chosen.a3Choice).toBe("a3");
    expect(expressWarnings(a3, chosen)).toEqual([]);
    expect(openWarnings(a3, chosen)).toEqual([]);
    expect(needsA3Choice(a3, chosen)).toBe(false);
    expect(canTickLooksRight([a3], [chosen])).toBe(true);
  });

  it("sets A4 fit-to-page and clears the old warning when Shrink to fit A4 is chosen", () => {
    const a3 = doc();
    const chosen = chooseA3Paper(a3, defaultPrintV2(a3), "a4");
    expect(chosen.paper).toBe("a4");
    expect(chosen.layout).toBe("fit_to_paper");
    expect(chosen.a3Choice).toBe("a4");
    expect(chosen.acceptedWarnings).toContain("paper_size_mismatch");
    expect(openWarnings(a3, chosen)).toEqual([]);
    expect(needsA3Choice(a3, chosen)).toBe(false);
    expect(canTickLooksRight([a3], [chosen])).toBe(true);
  });

  it("clears warnings for a mixed file (page 1 A4, later pages A3) under either choice", () => {
    const mixed = doc({}, {
      pageSize: "A4",
      widthMilli: 210_000,
      heightMilli: 297_000,
      pageEnvelope: { shortSideMilli: 297_000, longSideMilli: 420_000, mixed: true },
    });
    const asA3 = chooseA3Paper(mixed, defaultPrintV2(mixed), "a3");
    expect(asA3.paper).toBe("a3");
    expect(expressWarnings(mixed, asA3)).toEqual([]);
    expect(openWarnings(mixed, asA3)).toEqual([]);
    expect(canTickLooksRight([mixed], [asA3])).toBe(true);

    const asA4 = chooseA3Paper(mixed, defaultPrintV2(mixed), "a4");
    expect(asA4.paper).toBe("a4");
    expect(asA4.layout).toBe("fit_to_paper");
    expect(openWarnings(mixed, asA4)).toEqual([]);
    expect(canTickLooksRight([mixed], [asA4])).toBe(true);
  });

  it("still warns if the client later picks Short or Long on an A3 file, and does not auto-accept A4 on plain changePrint", () => {
    const a3 = doc();
    const onA3 = chooseA3Paper(a3, defaultPrint(a3), "a3");
    const onShort = changePrint(a3, onA3, { paper: "short" });
    expect(openWarnings(a3, onShort).map((w) => w.message)).toEqual(["File is A3, printing on Short"]);
    // Plain changePrint (e.g. group order or non-fit layout) keeps the A3->A4 mismatch open.
    const backToA4 = changePrint(a3, onShort, { paper: "a4", layout: "actual_size_centered" });
    expect(openWarnings(a3, backToA4).map((w) => w.message)).toEqual(["File is A3, printing on A4"]);
  });
});

describe("A3 prompt copy, variants and button prices", () => {
  const ready = { hasPlace: true, locating: false, previewError: false, sample: false };

  it("formats one-line questions for all-A3 and mixed files", () => {
    expect(a3QuestionLine("all")).toBe("This file is A3. How should it print?");
    expect(a3QuestionLine("mixed")).toBe("Some pages are A3. How should it print?");
  });

  it("builds A3 and Shrink-to-A4 quote variants without mutating the prints", () => {
    const base = [defaultPrintV2(doc())];
    const variants = a3PaperVariants(base, "file_1");
    expect(variants.a3[0].paper).toBe("a3");
    expect(variants.a4[0]).toMatchObject({ paper: "a4", layout: "fit_to_paper" });
    expect(base[0].paper).toBe("a4");
  });

  it("shows From pesos when shops list a price, 'Shop prices it' when no A3 price is listed, and never gets stuck on older servers", () => {
    expect(a3ButtonPrice("a3", { status: "ready", minor: 12000 }, ready)).toBe("From ₱120");
    expect(a3ButtonPrice("a4", { status: "ready", minor: 4350 }, ready)).toBe("From ₱43.50");
    expect(a3ButtonPrice("a3", { status: "ready", minor: null }, ready)).toBe("Shop prices it");
    expect(a3ButtonPrice("a4", { status: "ready", minor: null }, ready)).toBe("No shop nearby");
    expect(a3ButtonPrice("a3", { status: "loading" }, ready)).toBe("Checking price…");
    expect(a3ButtonPrice("a3", { status: "error" }, ready)).toBe("Could not check");
    expect(a3ButtonPrice("a3", undefined, { ...ready, canPrice: false })).toBe("Shop prices it");
    expect(a3ButtonPrice("a4", undefined, { ...ready, canPrice: false })).toBe("Priced next");
    expect(a3ButtonPrice("a3", undefined, { ...ready, hasPlace: false })).toBe("Priced next");
    expect(a3ButtonPrice("a4", undefined, { ...ready, hasPlace: false })).toBe("Priced next");
  });
});
