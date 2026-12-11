import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useExpressPageThumbs } from "@/hooks/useExpressPageThumbs";
import * as api from "@/lib/api";
import { clearThumbCache } from "@/lib/expressPageThumbs";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getPagePreviewUrl: jest.fn(),
}));

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makePrepared(pageCount: number, outputFileId = "file_out"): api.ExpressPreviewFile {
  return {
    fileId: "file_doc",
    analysisKey: "a".repeat(64),
    status: "ready",
    outputFileId,
    pages: Array.from({ length: pageCount }, (_, index) => ({
      page: index + 1,
      strongColourBps: 0,
      measuredTier: "bw",
      preview: {
        status: "ready",
        page: index + 1,
        downloadUrlPath: `/files/${outputFileId}/preview-url?page=${index + 1}`,
        retryPath: `/files/${outputFileId}/preview?page=${index + 1}`,
      },
    })),
  };
}

function linkFor(path: string, expiresAt = "2099-01-01T00:00:00.000Z"): api.ArtworkPreviewLink {
  const match = /\?page=(\d+)/.exec(path);
  const page = match ? Number(match[1]) : 1;
  return {
    fileId: "file_out",
    url: `https://preview.test/signed/${page}.png?t=${expiresAt}`,
    contentType: "image/png",
    page,
    expiresAt,
    expiresInSeconds: 900,
  };
}

beforeEach(() => {
  jest.mocked(api.getPagePreviewUrl).mockReset();
  clearThumbCache();
});

describe("useExpressPageThumbs", () => {
  it("never strands in-flight pages as skeletons when windowEnd grows on scroll (B1 trigger 1)", async () => {
    const pending = new Map<string, Deferred<api.ArtworkPreviewLink>>();
    jest.mocked(api.getPagePreviewUrl).mockImplementation((path: string) => {
      const def = deferred<api.ArtworkPreviewLink>();
      pending.set(path, def);
      return def.promise;
    });

    const prepared = makePrepared(18);
    const { result, rerender } = await renderHook(
      ({ windowEnd }: { windowEnd: number }) => useExpressPageThumbs(prepared, 18, windowEnd, true),
      { initialProps: { windowEnd: 12 } },
    );

    // Wait for the initial 3 concurrent workers (pages 1–3) to start.
    await waitFor(() => expect(pending.size).toBe(3));
    expect(result.current.thumbFor(0).kind).toBe("loading");

    // User scrolls past page 12 while pages 1–3 are still in flight.
    await rerender({ windowEnd: 18 });

    // Resolve every queued request in rounds until all 18 pages finish.
    for (let round = 0; round < 10; round++) {
      const batch = [...pending.entries()];
      if (!batch.length) break;
      pending.clear();
      await act(async () => {
        for (const [path, def] of batch) def.resolve(linkFor(path));
        await Promise.resolve();
      });
    }

    await waitFor(() => {
      for (let i = 0; i < 18; i++) {
        expect(result.current.thumbFor(i).kind).toBe("image");
      }
    });
  });

  it("never strands in-flight pages when preview polling replaces prepared with a cloned object (B1 trigger 2)", async () => {
    const pending = new Map<string, Deferred<api.ArtworkPreviewLink>>();
    jest.mocked(api.getPagePreviewUrl).mockImplementation((path: string) => {
      const def = deferred<api.ArtworkPreviewLink>();
      pending.set(path, def);
      return def.promise;
    });

    const initialPrepared = makePrepared(6);
    const { result, rerender } = await renderHook(
      ({ prepared }: { prepared: api.ExpressPreviewFile }) => useExpressPageThumbs(prepared, 6, 12, true),
      { initialProps: { prepared: initialPrepared } },
    );

    await waitFor(() => expect(pending.size).toBe(3));

    // A 1.5 s preview poll writes a fresh object for the same ready file.
    await rerender({ prepared: makePrepared(6) });

    for (let round = 0; round < 6; round++) {
      const batch = [...pending.entries()];
      if (!batch.length) break;
      pending.clear();
      await act(async () => {
        for (const [path, def] of batch) def.resolve(linkFor(path));
        await Promise.resolve();
      });
    }

    await waitFor(() => {
      for (let i = 0; i < 6; i++) {
        expect(result.current.thumbFor(i).kind).toBe("image");
      }
    });
    expect(api.getPagePreviewUrl).toHaveBeenCalledTimes(6);
  });

  it("keeps showing loading while prepared is still pending instead of falling back early", async () => {
    const pendingPrepared: api.ExpressPreviewFile = {
      fileId: "file_doc",
      analysisKey: "a".repeat(64),
      status: "pending",
    };
    const { result } = await renderHook(() => useExpressPageThumbs(pendingPrepared, 10, 12, true));
    expect(result.current.thumbFor(0).kind).toBe("loading");
    expect(result.current.thumbFor(9).kind).toBe("loading");
  });

  it("re-signs a stale URL once on markUnrenderable and falls back to failed only on a real error", async () => {
    let calls = 0;
    jest.mocked(api.getPagePreviewUrl).mockImplementation(async (path: string) => {
      calls++;
      // First read returns an already-expired signed URL; retry returns a fresh one.
      return linkFor(path, calls === 1 ? "2020-01-01T00:00:00.000Z" : "2099-01-01T00:00:00.000Z");
    });

    const prepared = makePrepared(1);
    const { result } = await renderHook(() => useExpressPageThumbs(prepared, 1, 12, true));

    await waitFor(() => expect(result.current.thumbFor(0).kind).toBe("image"));
    expect(result.current.thumbFor(0).uri).toContain("2020-01-01");

    // Image reports onError on the stale link -> hook evicts and re-signs once.
    await act(async () => {
      result.current.markUnrenderable(0);
    });
    await waitFor(() => expect(result.current.thumbFor(0).uri).toContain("2099-01-01"));
    expect(calls).toBe(2);

    // If the fresh image still errors, fall back cleanly to failed.
    await act(async () => {
      result.current.markUnrenderable(0);
    });
    expect(result.current.thumbFor(0).kind).toBe("failed");
  });
});
