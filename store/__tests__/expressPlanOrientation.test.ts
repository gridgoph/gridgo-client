import * as api from "@/lib/api";
import { ApiError, type ExpressDraftFile, type StoredFile } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { draftBody, printersBody, useExpress } from "@/store/express";
import { PLACE } from "@/test/expressPreviewFixtures";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), prepareExpressPreview: jest.fn() }));

const prepare = api.prepareExpressPreview as jest.MockedFunction<typeof api.prepareExpressPreview>;

// gridgo-client#512 (B9A9911F): a one-page 20 × 30 in plan, drawn landscape.
const LANDSCAPE_PLAN = {
  fileId: "file_plan_wide",
  originalFilename: "Sample-Site-Plan.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 1, pageSize: null, widthMilli: 762000, heightMilli: 508000 },
} as unknown as StoredFile;

function seed(orientation: "auto" | "portrait" | "landscape") {
  useExpress.getState().reset();
  const print = { ...defaultPrintV2(LANDSCAPE_PLAN), orientation };
  useExpress.setState({
    step: "preview",
    whoPrints: "on",
    files: [LANDSCAPE_PLAN],
    prints: [print],
    activeFileId: LANDSCAPE_PLAN.fileId,
    place: PLACE,
    fulfilment: "pickup",
  });
  return print;
}

beforeEach(() => prepare.mockReset());

it("opens a 20 × 30 in drawing as Plans on that size, Auto", () => {
  expect(seed("auto")).toMatchObject({ product: "plans", planSize: "20x30", orientation: "auto" });
});

it("prepares a plan in the orientation the client chose", async () => {
  seed("landscape");
  prepare.mockResolvedValue([{ fileId: LANDSCAPE_PLAN.fileId, analysisKey: "k".repeat(64), status: "ready", pages: [{ page: 1, strongColourBps: 0 }] }]);
  await useExpress.getState().preparePreview();
  const sent = prepare.mock.calls[0][0] as { productType: string; files: ExpressDraftFile[] };
  expect(sent.productType).toBe("plans");
  expect(sent.files[0]).toMatchObject({ paper: "20x30", orientation: "landscape", sides: "one" });
  expect(useExpress.getState().planOrientation).toBe(true);
});

it("goes back to Auto, and locks the forced choices, on a GRIDGO that refuses a plan's orientation", async () => {
  seed("landscape");
  prepare.mockImplementation(async (body) => {
    if (body.files.some((file) => file.orientation !== "auto")) throw new ApiError(400, { error: "invalid_express_plan" });
    return [{ fileId: LANDSCAPE_PLAN.fileId, analysisKey: "k".repeat(64), status: "ready", pages: [{ page: 1, strongColourBps: 0 }] }];
  });
  await useExpress.getState().preparePreview();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const state = useExpress.getState();
  expect(state.planOrientation).toBe(false);
  expect(state.prints[0].orientation).toBe("auto");
  expect(state.previewError).toBeNull();
  expect(prepare.mock.calls.map(([body]) => body.files[0].orientation)).toEqual(["landscape", "auto"]);
  // A file switched to Plans later stays Auto on this GRIDGO.
  useExpress.getState().setProduct("documents");
  useExpress.getState().changePrint(LANDSCAPE_PLAN.fileId, { orientation: "portrait" });
  useExpress.getState().setProduct("plans");
  expect(useExpress.getState().prints[0].orientation).toBe("auto");
});

it("still says a plan's own refusal when the orientation was already Auto", async () => {
  seed("auto");
  prepare.mockRejectedValue(new ApiError(400, { error: "invalid_express_plan" }));
  await useExpress.getState().preparePreview();
  expect(useExpress.getState().planOrientation).toBe(true);
  expect(useExpress.getState().previewError).not.toBeNull();
});

it("prices a plan GRIDGO could not prepare page by page at the shown size and orientation", () => {
  const print = seed("landscape");
  useExpress.setState({
    previews: { [specKey(print)]: { fileId: LANDSCAPE_PLAN.fileId, analysisKey: "f".repeat(64), status: "failed", fallback: { originalFile: true, reason: "render_failed", message: "Could not prepare" } } },
    supplierId: "sup_1",
    chosenShop: { supplierId: "sup_1", selectable: true, catalogItemIds: [] } as unknown as api.ExpressShop,
  });
  const read = printersBody(useExpress.getState());
  expect(read?.productType).toBe("plans");
  expect(read?.files[0]).toMatchObject({ paper: "20x30", orientation: "landscape", planType: "whiteprint", sides: "one" });
  expect(read?.files[0]).not.toHaveProperty("previewKey");
  const draft = draftBody(useExpress.getState());
  expect(draft?.files[0]).toMatchObject({ paper: "20x30", orientation: "landscape" });
  // Another size is another quote.
  useExpress.getState().changePrint(LANDSCAPE_PLAN.fileId, { planSize: "a1" });
  const next = useExpress.getState().prints[0];
  useExpress.setState({
    previews: { [specKey(next)]: { fileId: LANDSCAPE_PLAN.fileId, analysisKey: "f".repeat(64), status: "failed", fallback: { originalFile: true, reason: "render_failed", message: "Could not prepare" } } },
  });
  expect(printersBody(useExpress.getState())?.files[0]).toMatchObject({ paper: "a1", orientation: "landscape" });
});
