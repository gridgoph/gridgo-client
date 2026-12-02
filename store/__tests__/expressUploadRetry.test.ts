import * as api from "@/lib/api";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), uploadFile: jest.fn() }));

const uploadFile = jest.mocked(api.uploadFile);

async function settle() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

beforeEach(() => {
  useExpress.getState().reset();
  uploadFile.mockReset();
});

it("keeps a failed file on its row and Try again sends the same file with the same key", async () => {
  uploadFile.mockImplementationOnce(() => ({
    done: Promise.reject(new api.ApiError(502, null)),
    cancel: jest.fn(),
  }));
  useExpress.getState().upload({ uri: "file:///menu.pdf", name: "menu.pdf", mimeType: "application/pdf" });
  await settle();
  const [row] = useExpress.getState().uploads;
  expect(row.error).toBeTruthy();
  const firstKey = uploadFile.mock.calls[0][3]?.idempotencyKey;

  uploadFile.mockImplementationOnce(() => ({
    done: Promise.resolve({ fileId: "file_menu", state: "ready", originalFilename: "menu.pdf", detectedContentType: "application/pdf", size: 2000 } as api.StoredFile),
    cancel: jest.fn(),
  }));
  useExpress.getState().retryUpload(row.key);
  expect(useExpress.getState().uploads[0]).toMatchObject({ error: null, progress: 0 });
  await settle();

  expect(uploadFile).toHaveBeenCalledTimes(2);
  expect(uploadFile.mock.calls[1][0]).toEqual(uploadFile.mock.calls[0][0]);
  expect(uploadFile.mock.calls[1][3]).toMatchObject({ idempotencyKey: firstKey });
  expect(useExpress.getState().uploads).toHaveLength(0);
  expect(useExpress.getState().files.map((file) => file.fileId)).toEqual(["file_menu"]);
});

it("refuses a file over Express's 64 MB on its row, with both sizes, and never sends it", () => {
  useExpress.getState().upload({ uri: "file:///thesis.pdf", name: "thesis.pdf", mimeType: "application/pdf", size: 70 * 1024 * 1024 });
  expect(uploadFile).not.toHaveBeenCalled();
  const [row] = useExpress.getState().uploads;
  expect(row).toMatchObject({ refused: true, progress: null });
  expect(row.error).toMatch(/^This file is 70 MB\. The limit for this upload is 64 MB\./);
  // Try again cannot help a file that is too big.
  useExpress.getState().retryUpload(row.key);
  expect(uploadFile).not.toHaveBeenCalled();
});

it("sends Express files with the 64 MB ceiling, and marks GRIDGO's 413 as a refusal", async () => {
  uploadFile.mockImplementationOnce(() => ({
    done: Promise.reject(new api.ApiError(413, { error: "file_too_large", maxBytes: 64 * 1024 * 1024 })),
    cancel: jest.fn(),
  }));
  useExpress.getState().upload({ uri: "file:///menu.pdf", name: "menu.pdf", mimeType: "application/pdf", size: 10 * 1024 * 1024 });
  await settle();
  expect(useExpress.getState().uploads[0]).toMatchObject({ refused: true });
});

it("turns away a My files pick over Express's bounds instead of adding it", async () => {
  const getFile = jest.spyOn(api, "getFile").mockResolvedValueOnce({
    fileId: "file_big",
    state: "ready",
    originalFilename: "plans.pdf",
    detectedContentType: "application/pdf",
    size: 150 * 1024 * 1024,
    detected: { kind: "pdf", pageCount: 40 },
  } as api.StoredFile);
  await expect(useExpress.getState().addSavedFile("file_big")).resolves.toBe(
    "This file is 150 MB. The limit for Express is 64 MB. Save a smaller copy, or split it into parts.",
  );
  expect(useExpress.getState().files).toHaveLength(0);
  getFile.mockRestore();
});
