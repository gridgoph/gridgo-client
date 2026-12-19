import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { PREVIEW_NOT_PREPARED, previewNotPrepared, specKey } from "@/lib/expressPreview";
import { useExpress } from "@/store/express";
import { WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(),
}));

const prepare = api.prepareExpressPreview as jest.MockedFunction<typeof api.prepareExpressPreview>;

const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const KEY = "k".repeat(64);
const FAILED: api.ExpressPreviewFile = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: KEY, status: "failed" };
const READY: api.ExpressPreviewFile = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: KEY, status: "ready", outputFileId: "file_out", pages: [] };

/** Preview for one document GRIDGO said it could not prepare, with nothing to print from instead. */
function seedFailed(result: api.ExpressPreviewFile = FAILED) {
  useExpress.getState().reset();
  useExpress.setState({
    step: "preview",
    printVersion: 2,
    files: [WHO_PRINTS_FILE],
    prints: [PRINT],
    activeFileId: WHO_PRINTS_FILE.fileId,
    previews: { [specKey(PRINT)]: result },
  });
}

beforeEach(() => {
  prepare.mockReset();
});

it("tells a file with nothing to print from, from one that prints from the original", () => {
  expect(previewNotPrepared(FAILED)).toBe(true);
  expect(previewNotPrepared({ status: "failed", fallback: { originalFile: true, reason: "x", message: "y" } })).toBe(false);
  expect(previewNotPrepared(READY)).toBe(false);
  expect(previewNotPrepared({ status: "pending" })).toBe(false);
  expect(previewNotPrepared(null)).toBe(false);
  expect(PREVIEW_NOT_PREPARED).toBe("GRIDGO could not prepare these pages. Try again, or save the file again as a PDF and add that.");
});

// Before: a failed file counted as settled, so the step's Try again returned
// without asking and the pages were never prepared again.
it("asks GRIDGO to prepare a failed file afresh when Try again is tapped", async () => {
  seedFailed();
  prepare.mockResolvedValueOnce([READY]);

  const run = useExpress.getState().preparePreview({ retry: true });
  // Waiting at once: the step says it is checking, not that it failed.
  expect(useExpress.getState().previews[specKey(PRINT)].status).toBe("pending");
  await run;

  expect(prepare).toHaveBeenCalledTimes(1);
  expect(prepare.mock.calls[0][0]).toMatchObject({ retry: true, files: [expect.objectContaining({ fileId: WHO_PRINTS_FILE.fileId })] });
  expect(useExpress.getState().previews[specKey(PRINT)].status).toBe("ready");
  expect(useExpress.getState().previewError).toBeNull();
});

it("says so again when GRIDGO still cannot prepare it", async () => {
  seedFailed();
  prepare.mockResolvedValueOnce([FAILED]);
  await useExpress.getState().preparePreview({ retry: true });
  expect(previewNotPrepared(useExpress.getState().previews[specKey(PRINT)])).toBe(true);
});

it("does not ask again by itself: a failed file stays settled without the tap", async () => {
  seedFailed();
  await useExpress.getState().preparePreview();
  expect(prepare).not.toHaveBeenCalled();
  expect(useExpress.getState().previews[specKey(PRINT)].status).toBe("failed");
});

it("sends no retry when nothing failed", async () => {
  seedFailed(READY);
  await useExpress.getState().preparePreview({ retry: true });
  expect(prepare).not.toHaveBeenCalled();
});
