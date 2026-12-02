import * as api from "@/lib/api";
import { forgetPreparedPhotos } from "@/lib/upload/compress";
import { forgetUploads, uploadAll } from "@/lib/upload/batch";
import { newUploadKey, startUpload } from "@/lib/upload/send";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), uploadFile: jest.fn() }));

const mockRender = jest.fn();
const mockResize = jest.fn();
const mockSave = jest.fn();
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  ImageManipulator: {
    manipulate: () => ({
      renderAsync: () => mockRender(),
      resize: (size: unknown) => {
        mockResize(size);
        return { renderAsync: () => mockRender() };
      },
    }),
  },
}));

const mockGetInfo = jest.fn();
jest.mock("expo-file-system/legacy", () => ({ getInfoAsync: (...args: unknown[]) => mockGetInfo(...args) }));

const uploadFile = jest.mocked(api.uploadFile);

function answers(...results: (api.StoredFile | Error)[]) {
  for (const result of results) {
    uploadFile.mockImplementationOnce(() => ({
      done: result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
      cancel: jest.fn(),
    }));
  }
}

const stored = (fileId: string) => ({ fileId }) as api.StoredFile;

beforeEach(() => {
  uploadFile.mockReset();
  mockRender.mockReset();
  mockResize.mockReset();
  mockSave.mockReset();
  forgetPreparedPhotos();
  mockGetInfo.mockReset();
  mockGetInfo.mockResolvedValue({ exists: false, isDirectory: false });
  mockRender.mockResolvedValue({ width: 4000, height: 3000, saveAsync: (options: unknown) => mockSave(options) });
  mockSave.mockResolvedValue({ uri: "file:///cache/small.jpg", width: 2048, height: 1536 });
});

it("sends with an idempotency key and all three clocks", async () => {
  answers(stored("file_1"));
  const handle = startUpload({ uri: "file://a.pdf", name: "a.pdf", mimeType: "application/pdf" }, "artwork");
  await expect(handle.done).resolves.toMatchObject({ fileId: "file_1" });
  expect(uploadFile).toHaveBeenCalledWith(
    expect.objectContaining({ uri: "file://a.pdf" }),
    "artwork",
    undefined,
    // No size from the picker or the file system: the transfer gets the
    // budget of the largest artwork, never a floor that cuts a big file off.
    { idempotencyKey: handle.key, stallMs: 45_000, totalMs: 9_600_000, checkMs: 150_000 },
  );
});

it("tries a stalled line once more with the same file and the same key", async () => {
  answers(new api.ApiError(0, { error: "upload_stalled" }), stored("file_2"));
  const progress = jest.fn();
  const handle = startUpload({ uri: "file://a.pdf", name: "a.pdf" }, "artwork", progress);
  await expect(handle.done).resolves.toMatchObject({ fileId: "file_2" });
  expect(uploadFile).toHaveBeenCalledTimes(2);
  expect(uploadFile.mock.calls[1][3]).toMatchObject({ idempotencyKey: handle.key });
  expect(uploadFile.mock.calls[1][0]).toEqual(uploadFile.mock.calls[0][0]);
  // The bar starts over for the second try.
  expect(progress).toHaveBeenCalledWith(0);
});

it("does not retry a timeout after the bytes were sent: GRIDGO may have the file", async () => {
  answers(new api.ApiError(0, { error: "upload_timeout" }));
  const handle = startUpload({ uri: "file://a.pdf", name: "a.pdf" }, "artwork");
  await expect(handle.done).rejects.toMatchObject({ body: { error: "upload_timeout" } });
  expect(uploadFile).toHaveBeenCalledTimes(1);
});

it("a retry passes the first try's key back in", async () => {
  answers(new api.ApiError(503, { error: "minio_unavailable" }), stored("file_3"));
  const first = startUpload({ uri: "file://a.pdf", name: "a.pdf" }, "artwork");
  await expect(first.done).rejects.toBeTruthy();
  const again = startUpload({ uri: "file://a.pdf", name: "a.pdf" }, "artwork", undefined, { idempotencyKey: first.key });
  await expect(again.done).resolves.toMatchObject({ fileId: "file_3" });
  expect(again.key).toBe(first.key);
  expect(uploadFile.mock.calls[1][3]).toMatchObject({ idempotencyKey: first.key });
});

it("shrinks a big receipt photo to a 2048 px JPEG before sending it", async () => {
  answers(stored("file_4"));
  const handle = startUpload(
    { uri: "file:///cache/IMG_1.png", name: "IMG_1.png", mimeType: "image/png", size: 3_900_000 },
    "payment_proof",
  );
  await expect(handle.done).resolves.toMatchObject({ fileId: "file_4" });
  expect(mockResize).toHaveBeenCalledWith({ width: 2048 });
  expect(mockSave).toHaveBeenCalledWith({ compress: 0.8, format: "jpeg" });
  expect(uploadFile.mock.calls[0][0]).toMatchObject({ uri: "file:///cache/small.jpg", name: "IMG_1.jpg", mimeType: "image/jpeg" });
});

it("weighs the smaller photo, not the one picked, against the purpose's limit", async () => {
  answers(stored("file_small"));
  mockGetInfo.mockResolvedValueOnce({ exists: true, isDirectory: false, size: 520_000 });
  // 16 MB as picked is over a receipt's 15 MB; the 2048 px JPEG that goes is not.
  const handle = startUpload(
    { uri: "file:///cache/IMG_2.png", name: "IMG_2.png", mimeType: "image/png", size: 16 * 1024 * 1024 },
    "payment_proof",
  );
  await expect(handle.done).resolves.toMatchObject({ fileId: "file_small" });
  expect(mockGetInfo).toHaveBeenCalledWith("file:///cache/small.jpg");
  expect(uploadFile.mock.calls[0][0]).toMatchObject({ uri: "file:///cache/small.jpg", size: 520_000 });
});

it("never shrinks artwork, and sends a photo as picked when shrinking fails", async () => {
  answers(stored("file_5"), stored("file_6"));
  await startUpload({ uri: "file:///art.jpg", name: "art.jpg", mimeType: "image/jpeg", size: 9_000_000 }, "artwork").done;
  expect(mockRender).not.toHaveBeenCalled();
  expect(uploadFile.mock.calls[0][0]).toMatchObject({ uri: "file:///art.jpg" });

  mockRender.mockRejectedValueOnce(new Error("decode failed"));
  await startUpload({ uri: "file:///odd.jpg", name: "odd.jpg", mimeType: "image/jpeg", size: 5_000_000 }, "refund_evidence").done;
  expect(uploadFile.mock.calls[1][0]).toMatchObject({ uri: "file:///odd.jpg", name: "odd.jpg" });
});

describe("uploadAll", () => {
  const a = { uri: "file:///a.jpg", name: "a.jpg", mimeType: "image/jpeg" };
  const b = { uri: "file:///b.jpg", name: "b.jpg", mimeType: "image/jpeg" };

  afterEach(() => forgetUploads([a, b], "support_chat_image"));

  it("keeps the photos that landed, so Send again only sends the one that failed", async () => {
    uploadFile.mockImplementation((asset) => ({
      done: asset.uri === a.uri ? Promise.resolve(stored("file_a")) : Promise.reject(new api.ApiError(503, null)),
      cancel: jest.fn(),
    }));
    await expect(uploadAll([a, b], "support_chat_image")).rejects.toBeTruthy();
    const firstKeyForB = uploadFile.mock.calls.find(([asset]) => asset.uri === b.uri)?.[3]?.idempotencyKey;
    uploadFile.mockClear();
    uploadFile.mockImplementation(() => ({ done: Promise.resolve(stored("file_b")), cancel: jest.fn() }));

    await expect(uploadAll([a, b], "support_chat_image")).resolves.toEqual(["file_a", "file_b"]);
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(uploadFile.mock.calls[0][0]).toMatchObject({ uri: b.uri });
    // The same request again: a GRIDGO that replays keys answers with the stored file.
    expect(uploadFile.mock.calls[0][3]).toMatchObject({ idempotencyKey: firstKeyForB });
  });
});

it("makes keys from a secure random source only, never Math.random", () => {
  const random = jest.spyOn(Math, "random");
  const a = newUploadKey();
  const b = newUploadKey();
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(b).not.toBe(a);
  expect(random).not.toHaveBeenCalled();
  random.mockRestore();
});
