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
