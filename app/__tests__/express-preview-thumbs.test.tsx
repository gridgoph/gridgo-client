import { act, screen, waitFor } from "@testing-library/react-native";

import { PreviewStep } from "@/components/express/PreviewStep";
import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { clearThumbCache } from "@/lib/expressPageThumbs";
import { geometryKey, specKey } from "@/lib/expressPreview";
import { useExpress } from "@/store/express";
import { PLACE } from "@/test/expressPreviewFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(),
}));

const TEN_PAGE_FILE = {
  fileId: "file_ten",
  originalFilename: "Ten-Page-Handout.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 10, pageSize: "A4", widthMilli: 210000, heightMilli: 297000 },
} as api.StoredFile;

function tenPages(withPreview = true): api.ExpressPreviewPage[] {
  return Array.from({ length: 10 }, (_, index) => {
    const page = index + 1;
    return {
      page,
      strongColourBps: page === 3 ? 4500 : 0,
      measuredTier: page === 3 ? "full" : "bw",
      ...(withPreview
        ? {
            preview: {
              status: "ready" as const,
              page,
              downloadUrlPath: `/files/file_out_ten/preview-url?page=${page}`,
              retryPath: `/files/file_out_ten/preview?page=${page}`,
            },
          }
        : {}),
    };
  });
}

function seedTenPageDoc(withPreview = true) {
  useExpress.getState().reset();
  clearThumbCache();
  const print = defaultPrintV2(TEN_PAGE_FILE);
  const pages = tenPages(withPreview);
  useExpress.setState({
    step: "files",
    whoPrints: "on",
    files: [TEN_PAGE_FILE],
    prints: [print],
    activeFileId: TEN_PAGE_FILE.fileId,
    place: PLACE,
    fulfilment: "pickup",
    previews: {
      [specKey(print)]: {
        fileId: TEN_PAGE_FILE.fileId,
        analysisKey: "c".repeat(64),
        status: "ready",
        outputFileId: withPreview ? "file_out_ten" : undefined,
        pages,
      },
    },
    measures: { [geometryKey(print)]: pages },
  });
  return print;
}

beforeEach(() => {
  jest.mocked(api.getPagePreviewUrl).mockReset();
  clearThumbCache();
});

it("keeps previewView on the single unified layout when opening Preview for a 10-page document", () => {
  seedTenPageDoc();
  useExpress.getState().goTo("preview");
  expect(useExpress.getState()).toMatchObject({ step: "preview", previewView: "settings" });
});

it("loads real rendered page thumbnails for every page in the initial window", async () => {
  seedTenPageDoc(true);
  useExpress.getState().goTo("preview");
  jest.mocked(api.getPagePreviewUrl).mockImplementation(async (path: string) => {
    const match = /\?page=(\d+)/.exec(path);
    const page = match ? Number(match[1]) : 1;
    return {
      fileId: "file_out_ten",
      url: `https://preview.test/file_out_ten/page-${page}.png`,
      contentType: "image/png",
      page,
      expiresAt: "2099-01-01T00:00:00.000Z",
      expiresInSeconds: 900,
    };
  });

  await renderScreen(<PreviewStep />);

  await waitFor(() => {
    expect(screen.getByTestId("preview-page-thumb-1")).toBeTruthy();
    expect(screen.getByTestId("preview-page-thumb-10")).toBeTruthy();
  });
  expect(screen.getByTestId("preview-page-thumb-3").props.source).toEqual([
    { uri: "https://preview.test/file_out_ten/page-3.png" },
  ]);
  expect(api.getPagePreviewUrl).toHaveBeenCalledWith("/files/file_out_ten/preview-url?page=1");
  expect(api.getPagePreviewUrl).toHaveBeenCalledWith("/files/file_out_ten/preview-url?page=10");
});

it("retries 503 preview_busy responses and renders the page image once ready", async () => {
  jest.useFakeTimers();
  try {
    seedTenPageDoc(true);
    useExpress.getState().goTo("preview");
    let page1Attempts = 0;
    jest.mocked(api.getPagePreviewUrl).mockImplementation(async (path: string) => {
      const match = /\?page=(\d+)/.exec(path);
      const page = match ? Number(match[1]) : 1;
      if (page === 1 && page1Attempts++ === 0) {
        throw new api.ApiError(503, { error: "preview_busy", retryAfterMs: 400 });
      }
      return {
        fileId: "file_out_ten",
        url: `https://preview.test/retry/page-${page}.png`,
        contentType: "image/png",
        page,
        expiresAt: "2099-01-01T00:00:00.000Z",
        expiresInSeconds: 900,
      };
    });

    const view = await renderScreen(<PreviewStep />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5500);
    });
    expect(screen.getByTestId("preview-page-thumb-1").props.source).toEqual([
      { uri: "https://preview.test/retry/page-1.png" },
    ]);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it("shows a clean minimal fallback tile when a page preview fails to load", async () => {
  seedTenPageDoc(true);
  useExpress.getState().goTo("preview");
  jest.mocked(api.getPagePreviewUrl).mockRejectedValue(new api.ApiError(503, { error: "preview_generation_failed" }));

  await renderScreen(<PreviewStep />);

  await waitFor(() => {
    expect(screen.getByTestId("preview-page-fallback-1")).toBeTruthy();
    expect(screen.getByTestId("preview-page-fallback-10")).toBeTruthy();
  });
  expect(screen.queryByTestId("preview-page-thumb-1")).toBeNull();
});
