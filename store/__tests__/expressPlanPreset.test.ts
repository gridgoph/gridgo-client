import * as api from "@/lib/api";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getFile: jest.fn() }));

function file(fileId: string, widthMilli: number, heightMilli: number): api.StoredFile {
  return {
    fileId,
    state: "ready",
    detectedContentType: "application/pdf",
    detected: { pageCount: 1, widthMilli, heightMilli },
  } as api.StoredFile;
}

// A1 is 594 × 841 mm; A4 is 210 × 297 mm.
const A1_DRAWING = file("file_a1", 594_000, 841_000);
const A4_PAGE = file("file_a4", 210_000, 297_000);

beforeEach(() => useExpress.getState().reset());

describe("a plan card's preset (gridgo-client#505)", () => {
  it("opens the file as Plans of that type, with the size read from the file", () => {
    useExpress.getState().presetPlan("blue_ink");
    useExpress.getState().addFile(A1_DRAWING);
    expect(useExpress.getState().prints[0]).toMatchObject({
      product: "plans",
      planType: "blue_ink",
      planSize: "a1",
      switchedToPlans: false,
    });
  });

  it("opens a file that is not plan-sized as Plans too, on the default size", () => {
    useExpress.getState().presetPlan("blue_paper");
    useExpress.getState().addFile(A4_PAGE);
    expect(useExpress.getState().prints[0]).toMatchObject({ product: "plans", planType: "blue_paper", planSize: "24x36" });
  });

  it("leaves type, size and copies the client's to change", () => {
    useExpress.getState().presetPlan("whiteprint");
    useExpress.getState().addFile(A1_DRAWING);
    useExpress.getState().changePrint("file_a1", { planType: "blue_paper", planSize: "a0", copies: 3 });
    expect(useExpress.getState().prints[0]).toMatchObject({ planType: "blue_paper", planSize: "a0", copies: 3 });
  });

  it("is gone after the flow resets, so Express opens on documents again", () => {
    useExpress.getState().presetPlan("whiteprint");
    useExpress.getState().reset();
    useExpress.getState().addFile(A4_PAGE);
    expect(useExpress.getState().planPreset).toBeNull();
    expect(useExpress.getState().prints[0].product).toBe("documents");
  });

  it("does not touch a group's files, which print documents", () => {
    useExpress.setState({ group: { id: "grp_1" }, printVersion: 1 });
    useExpress.getState().presetPlan("whiteprint");
    useExpress.getState().addFile(A4_PAGE);
    expect(useExpress.getState().prints[0].product).toBe("documents");
  });
});
