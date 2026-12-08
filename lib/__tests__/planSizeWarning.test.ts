import type { StoredFile } from "@/lib/api";
import { canTickLooksRight, changePrint, defaultPrintV2, expressWarnings, filePlanName, openWarnings, type ExpressPrint } from "@/lib/express";
import { PLAN_SIZES, planSizeLabel, previewFile } from "@/lib/expressPreview";
import { useExpress } from "@/store/express";

// gridgo-client#516 (issue report 3BE4D3B1): Plans warns about a file whose
// size is not the chosen plan size, exactly as Documents warns about paper.

function file(detected: Partial<NonNullable<StoredFile["detected"]>>): StoredFile {
  return {
    fileId: "file_plan",
    originalFilename: "Sample-Plan.pdf",
    state: "ready",
    detectedContentType: "application/pdf",
    detected: { pageCount: 1, pageSize: null, widthMilli: null, heightMilli: null, ...detected },
  } as unknown as StoredFile;
}

const A5 = file({ pageSize: "A5", widthMilli: 148_000, heightMilli: 210_000 });
// gridgo-api names pages only up to A3, so an A1 page arrives unnamed.
const A1 = file({ widthMilli: 594_000, heightMilli: 841_000 });
const A1_WIDE = file({ widthMilli: 841_000, heightMilli: 594_000 });
const INCH_30X40 = file({ widthMilli: 762_000, heightMilli: 1_016_000 });

function plans(source: StoredFile, change: Partial<ExpressPrint> = {}): ExpressPrint {
  return { ...defaultPrintV2(source), product: "plans", switchedToPlans: false, ...change };
}

describe("the Plans file card's own size", () => {
  it("names the file's own size, never the chosen plan size", () => {
    expect(filePlanName(A5.detected)).toBe("A5");
    expect(filePlanName(A1.detected)).toBe("A1");
    expect(filePlanName(A1_WIDE.detected)).toBe("A1");
    expect(filePlanName(INCH_30X40.detected)).toBe("30 × 40 in · portrait");
    expect(filePlanName(file({}).detected)).toBeNull();
  });
});

describe("the Plans size check", () => {
  it("warns about an A5 file on 30×40 in with Keep only, and holds Looks right until it is kept", () => {
    let print = plans(A5, { planSize: "30x40" });
    expect(expressWarnings(A5, print)).toEqual([
      { code: "paper_size_mismatch", message: "File is A5, printing on 30×40 in", fix: null },
    ]);
    expect(canTickLooksRight([A5], [print])).toBe(false);
    print = { ...print, acceptedWarnings: ["paper_size_mismatch"] };
    expect(openWarnings(A5, print)).toEqual([]);
    expect(canTickLooksRight([A5], [print])).toBe(true);
  });

  it("offers Use A1 for an A1 file on 30×40 in, which switches the size and clears the warning", () => {
    const print = plans(A1, { planSize: "30x40" });
    const [warning] = expressWarnings(A1, print);
    expect(warning.message).toBe("File is A1, printing on 30×40 in");
    expect(warning.fix).toEqual({ label: "Use A1", change: { planSize: "a1" } });
    expect(canTickLooksRight([A1], [print])).toBe(false);
    const fixed = changePrint(A1, print, warning.fix!.change);
    expect(fixed.planSize).toBe("a1");
    expect(expressWarnings(A1, fixed)).toEqual([]);
    expect(canTickLooksRight([A1], [fixed])).toBe(true);
  });

  it("offers an inch plan size in the Size picker's words", () => {
    const [warning] = expressWarnings(INCH_30X40, plans(INCH_30X40, { planSize: "24x36" }));
    expect(warning.message).toBe("File is 30×40 in, printing on 24×36 in");
    expect(warning.fix).toEqual({ label: "Use 30×40 in", change: { planSize: "30x40" } });
  });

  it("names every plan size as the Size picker does", () => {
    for (const { value } of PLAN_SIZES) {
      expect(expressWarnings(A5, plans(A5, { planSize: value }))[0].message).toBe(`File is A5, printing on ${planSizeLabel(value)}`);
    }
  });

  it("is quiet for a file that is the chosen plan size, either way up, or of unknown size", () => {
    expect(expressWarnings(INCH_30X40, plans(INCH_30X40, { planSize: "30x40" }))).toEqual([]);
    expect(expressWarnings(A1_WIDE, plans(A1_WIDE, { planSize: "a1" }))).toEqual([]);
    expect(expressWarnings(file({}), plans(file({}), { planSize: "30x40" }))).toEqual([]);
  });

  it("re-checks on a size change and drops a kept warning that no longer applies", () => {
    let print: ExpressPrint = { ...plans(A1, { planSize: "30x40" }), acceptedWarnings: ["paper_size_mismatch"] };
    print = changePrint(A1, print, { planSize: "24x36" });
    expect(print.acceptedWarnings).toEqual(["paper_size_mismatch"]);
    print = changePrint(A1, print, { planSize: "a1" });
    expect(print.acceptedWarnings).toEqual([]);
    print = changePrint(A1, print, { planSize: "a0" });
    expect(openWarnings(A1, print).map((warning) => warning.message)).toEqual(["File is A1, printing on A0"]);
  });

  it("re-checks on a plan type change", () => {
    const print = plans(A5, { planSize: "30x40" });
    expect(expressWarnings(A5, changePrint(A5, print, { planType: "blue_paper" })).map((warning) => warning.message)).toEqual([
      "File is A5, printing on 30×40 in",
    ]);
  });
});

// Review of #573 (B1): Documents and Plans share `paper_size_mismatch`, so a
// Keep on one product must not answer the other's warning.
describe("a kept size warning across a product change", () => {
  function seed(print: ExpressPrint) {
    useExpress.getState().reset();
    useExpress.setState({ files: [A5], prints: [print], activeFileId: A5.fileId });
  }

  it("asks again on Plans after a Keep on Documents", () => {
    seed({ ...defaultPrintV2(A5), planSize: "30x40" });
    expect(openWarnings(A5, useExpress.getState().prints[0]).map((warning) => warning.message)).toEqual(["File is A5, printing on A4"]);
    useExpress.getState().acceptWarning(A5.fileId, "paper_size_mismatch");
    useExpress.getState().setProduct("plans");
    const [print] = useExpress.getState().prints;
    expect(print.acceptedWarnings).toEqual([]);
    expect(openWarnings(A5, print).map((warning) => warning.message)).toEqual(["File is A5, printing on 30×40 in"]);
    expect(canTickLooksRight([A5], [print])).toBe(false);
  });

  it("asks again on Documents after a Keep on Plans", () => {
    seed(plans(A5, { planSize: "30x40" }));
    useExpress.getState().acceptWarning(A5.fileId, "paper_size_mismatch");
    useExpress.getState().setProduct("documents");
    const [print] = useExpress.getState().prints;
    expect(print.acceptedWarnings).toEqual([]);
    expect(openWarnings(A5, print).map((warning) => warning.message)).toEqual(["File is A5, printing on A4"]);
    expect(canTickLooksRight([A5], [print])).toBe(false);
  });

  it("keeps an accepted RGB warning that still applies", () => {
    const rgb = { ...A5, detected: { ...A5.detected!, colorMode: "rgb" } } as StoredFile;
    useExpress.getState().reset();
    useExpress.setState({
      files: [rgb],
      prints: [{ ...defaultPrintV2(rgb), colour: "colour", acceptedWarnings: ["paper_size_mismatch", "rgb_colour"] }],
      activeFileId: rgb.fileId,
    });
    useExpress.getState().setProduct("plans");
    expect(useExpress.getState().prints[0].acceptedWarnings).toEqual(["rgb_colour"]);
  });
});

describe("a kept Plans warning on the order", () => {
  it("is sent with the plan as the paper-size-mismatch accepted warning", () => {
    useExpress.getState().reset();
    useExpress.setState({ files: [A5], prints: [plans(A5, { planSize: "30x40" })], activeFileId: A5.fileId });
    useExpress.getState().acceptWarning(A5.fileId, "paper_size_mismatch");
    const [print] = useExpress.getState().prints;
    expect(canTickLooksRight([A5], [print])).toBe(true);
    expect(previewFile(print)).toMatchObject({ paper: "30x40", acceptedWarnings: ["paper_size_mismatch"] });
  });
});
