import type { ExpressPreviewFile, ExpressPreviewPage } from "@/lib/api";
import { REPORT_PAGES } from "@/test/expressPreviewFixtures";

/** GRIDGO's prepared print with a picture resolver on every page (gridgo-api#484). */
export function preparedWithPages(pages: ExpressPreviewPage[] = REPORT_PAGES): ExpressPreviewFile {
  return {
    fileId: "file_report",
    analysisKey: "a".repeat(64),
    status: "ready",
    outputFileId: "file_output",
    pages: pages.map((row, index) => ({
      ...row,
      outputPage: index + 1,
      preview: {
        page: index + 1,
        status: "pending",
        downloadUrlPath: `/files/file_output/preview-url?page=${index + 1}`,
        retryPath: `/files/file_output/preview?page=${index + 1}`,
      },
    })),
  };
}

export function signedPage(page: number) {
  return {
    fileId: "file_output",
    contentType: "image/png",
    page,
    url: `https://files.example.test/output-page-${page}.png`,
    expiresAt: "2099-01-01T00:00:00.000Z",
    expiresInSeconds: 600,
  };
}
