import { ApiError } from "@/lib/api";
import { pagePreviewFailure, PREVIEW_BUSY_WAIT_MS, PREVIEW_COOLDOWN_MS } from "@/lib/artworkPreview";
import { pageImageSource } from "@/lib/expressPreview";
import { REPORT_PAGES } from "@/test/expressPreviewFixtures";
import { preparedWithPages } from "@/test/viewerPages";

// gridgo-api#484 (CEB14BA0): where each page of the viewer is read from.
describe("pageImageSource", () => {
  it("reads each printed page from its own resolver, by output position", () => {
    const prepared = preparedWithPages([REPORT_PAGES[1], REPORT_PAGES[3]]);
    expect(pageImageSource(prepared, 1)).toEqual({
      page: 2,
      downloadUrlPath: "/files/file_output/preview-url?page=2",
      retryPath: "/files/file_output/preview?page=2",
    });
  });

  it("has nothing while the print is still being prepared", () => {
    expect(pageImageSource({ fileId: "f", analysisKey: "k", status: "pending" }, 0)).toBeNull();
    expect(pageImageSource(null, 0)).toBeNull();
  });

  it("on an API without page resolvers, draws only page one, never page one's picture for a later page", () => {
    const older = { fileId: "f", analysisKey: "k", status: "ready", outputFileId: "file_output", pages: REPORT_PAGES };
    expect(pageImageSource(older, 0)).toEqual({ page: 1, downloadUrlPath: "/files/file_output/preview-url", retryPath: "/files/file_output/preview" });
    expect(pageImageSource(older, 1)).toBeNull();
  });
});

describe("pagePreviewFailure", () => {
  it("names the page and keeps GRIDGO's wait", () => {
    expect(pagePreviewFailure(new ApiError(503, { error: "preview_busy" }), 4)).toMatchObject({
      message: "GRIDGO is still drawing other pages. Page 4 will try again in a few seconds.",
      retryAfterMs: PREVIEW_BUSY_WAIT_MS,
    });
    expect(pagePreviewFailure(new ApiError(429, { error: "preview_retry_later" }), 4)).toMatchObject({
      message: "GRIDGO tried page 4 a moment ago. You can retry in about 30 seconds.",
      retryAfterMs: PREVIEW_COOLDOWN_MS,
    });
    expect(pagePreviewFailure(new TypeError("offline"), 2).message).toBe("Page 2 did not load. Check your connection and retry.");
    expect(pagePreviewFailure(new ApiError(400, { error: "invalid_preview_page" }), 9).message).toBe("GRIDGO could not draw page 9 just now. Retry.");
  });
});
