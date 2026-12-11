import {
  clearThumbCache,
  dropCachedThumb,
  nextThumbWindow,
  readCachedThumb,
  readyPreviewForThumbnails,
  requestedThumbSources,
  THUMB_CACHE_MAX,
  THUMB_SCROLL_AHEAD,
  thumbCacheKey,
  writeCachedThumb,
} from "@/lib/expressPageThumbs";
import type { ExpressPreviewFile, StoredFile } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";

beforeEach(() => {
  clearThumbCache();
});

function preparedFile(pageCount: number, withPerPageUrls = true): ExpressPreviewFile {
  return {
    fileId: "file_doc",
    analysisKey: "a".repeat(64),
    status: "ready",
    outputFileId: "file_out",
    pages: Array.from({ length: pageCount }, (_, index) => ({
      page: index + 1,
      strongColourBps: 0,
      measuredTier: "bw",
      ...(withPerPageUrls
        ? {
            preview: {
              status: "ready" as const,
              page: index + 1,
              downloadUrlPath: `/files/file_out/preview-url?page=${index + 1}`,
              retryPath: `/files/file_out/preview?page=${index + 1}`,
            },
          }
        : {}),
    })),
  };
}

describe("expressPageThumbs cache", () => {
  it("stores and reads fresh signed URLs, and drops stale ones", () => {
    const now = Date.parse("2026-12-11T04:00:00.000Z");
    writeCachedThumb("/files/out/preview-url?page=1", {
      uri: "https://example.test/page-1.png",
      expiresAt: "2026-12-11T04:15:00.000Z",
    });
    expect(readCachedThumb("/files/out/preview-url?page=1", now)).toEqual({
      uri: "https://example.test/page-1.png",
      expiresAt: "2026-12-11T04:15:00.000Z",
    });

    // Near or past expiry is evicted rather than returning a broken signed URL.
    const nearExpiry = Date.parse("2026-12-11T04:14:55.000Z");
    expect(readCachedThumb("/files/out/preview-url?page=1", nearExpiry)).toBeNull();
    expect(readCachedThumb("/files/out/preview-url?page=1", now)).toBeNull();
  });

  it("bounds memory to THUMB_CACHE_MAX entries by dropping the oldest", () => {
    for (let i = 0; i < THUMB_CACHE_MAX + 5; i++) {
      writeCachedThumb(`/files/out/preview-url?page=${i}`, { uri: `https://example.test/${i}.png`, expiresAt: null });
    }
    expect(readCachedThumb("/files/out/preview-url?page=0")).toBeNull();
    expect(readCachedThumb("/files/out/preview-url?page=4")).toBeNull();
    expect(readCachedThumb("/files/out/preview-url?page=5")).toEqual({ uri: "https://example.test/5.png", expiresAt: null });
    expect(readCachedThumb(`/files/out/preview-url?page=${THUMB_CACHE_MAX + 4}`)).toEqual({
      uri: `https://example.test/${THUMB_CACHE_MAX + 4}.png`,
      expiresAt: null,
    });
  });

  it("removes a single entry with dropCachedThumb", () => {
    writeCachedThumb("/files/out/preview-url?page=1", { uri: "https://example.test/1.png", expiresAt: null });
    dropCachedThumb("/files/out/preview-url?page=1");
    expect(readCachedThumb("/files/out/preview-url?page=1")).toBeNull();
  });
});

describe("requestedThumbSources", () => {
  it("returns ordered page sources capped at windowEnd and pageCount", () => {
    const sources = requestedThumbSources(preparedFile(20), 20, 5);
    expect(sources.map((row) => row.page)).toEqual([1, 2, 3, 4, 5]);
    expect(sources[0].downloadUrlPath).toBe("/files/file_out/preview-url?page=1");
  });

  it("returns nothing when preview is missing, pending or failed", () => {
    expect(requestedThumbSources(null, 10, 12)).toEqual([]);
    expect(requestedThumbSources({ fileId: "f", analysisKey: "k", status: "pending" }, 10, 12)).toEqual([]);
    expect(
      requestedThumbSources(
        { fileId: "f", analysisKey: "k", status: "failed", fallback: { originalFile: true, reason: "render_failed", message: "fallback" } },
        10,
        12,
      ),
    ).toEqual([]);
  });
});

describe("nextThumbWindow", () => {
  it("expands ahead of the scrolled viewport without ever shrinking", () => {
    expect(nextThumbWindow(12, 0, 358, 76, 30)).toBe(12);
    expect(nextThumbWindow(12, 760, 358, 76, 30)).toBe(15 + THUMB_SCROLL_AHEAD);
    expect(nextThumbWindow(25, 0, 358, 76, 30)).toBe(25);
    expect(nextThumbWindow(12, 3000, 358, 76, 30)).toBe(30);
  });
});

describe("readyPreviewForThumbnails", () => {
  const docFile = {
    fileId: "file_doc",
    originalFilename: "Doc.pdf",
    state: "ready",
    detectedContentType: "application/pdf",
    detected: { pageCount: 10, pageSize: "A4", widthMilli: 210000, heightMilli: 297000 },
  } as StoredFile;

  it("keeps the ready Auto preview while Choose is still preparing and even after Choose finishes ready", () => {
    const autoPrint = defaultPrintV2(docFile);
    const choosePrint = { ...autoPrint, colourMode: "choose" as const, colourPages: "3, 5" };
    const bwPrint = { ...autoPrint, colourMode: "all_bw" as const };
    const autoReady = preparedFile(10);
    const chooseReady: ExpressPreviewFile = { ...preparedFile(10), outputFileId: "file_out_choose" };
    const bwReady: ExpressPreviewFile = { ...preparedFile(10), outputFileId: "file_out_bw" };

    // While Choose is still preparing:
    expect(readyPreviewForThumbnails({ [specKey(autoPrint)]: autoReady }, choosePrint)).toBe(autoReady);

    // Even after Choose and All B&W are ready with new outputFileIds, keep Auto so thumbnails never flash:
    const allReady = {
      [specKey(autoPrint)]: autoReady,
      [specKey(choosePrint)]: chooseReady,
      [specKey(bwPrint)]: bwReady,
    };
    expect(readyPreviewForThumbnails(allReady, choosePrint)).toBe(autoReady);
    expect(readyPreviewForThumbnails(allReady, bwPrint)).toBe(autoReady);
  });

  it("does not reuse thumbnails across different paper sizes", () => {
    const autoA4 = defaultPrintV2(docFile);
    const chooseLong = { ...autoA4, paper: "long" as const, colourMode: "choose" as const };
    const previews = { [specKey(autoA4)]: preparedFile(10) };
    expect(readyPreviewForThumbnails(previews, chooseLong)).toBeNull();
  });

  it("derives a stable expo-image cache key per rendered page path", () => {
    expect(thumbCacheKey("/files/file_out/preview-url?page=3")).toBe("express-thumb:/files/file_out/preview-url?page=3");
  });
});
