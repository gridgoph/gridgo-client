import * as api from "@/lib/api";
import { artworkErrorMessage } from "@/lib/artworkUpload";
import { ConnectionError } from "@/lib/connectionError";
import { isLocalRefusal, startUpload } from "@/lib/upload/send";

// The edges of one upload (gridgo-client big uploads, gridgo-api#520): the
// limit to the byte, an empty file, a picker with no size, GRIDGO's own 413,
// a stall, a dropped line and its retry, a key GRIDGO is still finishing,
// cancel, and two at once.

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), uploadFile: jest.fn() }));

const mockGetInfo = jest.fn();
jest.mock("expo-file-system/legacy", () => ({ getInfoAsync: (...args: unknown[]) => mockGetInfo(...args) }));

const uploadFile = jest.mocked(api.uploadFile);
const MIB = 1024 * 1024;
const LIMIT = 99_000_000;
const pdf = (size?: number | null, name = "poster.pdf") => ({ uri: `file:///${name}`, name, mimeType: "application/pdf", size });
const stored = (fileId: string) => ({ fileId }) as api.StoredFile;

function answers(...results: (api.StoredFile | Error)[]) {
  for (const result of results) {
    uploadFile.mockImplementationOnce(() => ({
      done: result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
      cancel: jest.fn(),
    }));
  }
}

beforeEach(() => {
  uploadFile.mockReset();
  mockGetInfo.mockReset();
  mockGetInfo.mockResolvedValue({ exists: false, isDirectory: false });
});

describe("the limit", () => {
  it("sends a file of exactly the limit", async () => {
    answers(stored("file_exact"));
    await expect(startUpload(pdf(LIMIT), "artwork").done).resolves.toMatchObject({ fileId: "file_exact" });
    expect(uploadFile).toHaveBeenCalledTimes(1);
  });

  it("refuses one byte over on the phone, and sends nothing", async () => {
    const error = await startUpload(pdf(LIMIT + 1), "artwork").done.catch((caught: unknown) => caught);
    expect(uploadFile).not.toHaveBeenCalled();
    expect(isLocalRefusal(error)).toBe(true);
    expect(artworkErrorMessage(error)).toBe(
      "This file is just over 100 MB. The limit for this upload is 100 MB. Flatten the layers or export at a lower resolution, then choose it again.",
    );
  });

  it("holds each purpose to its own limit", async () => {
    const error = await startUpload({ ...pdf(16 * MIB), mimeType: "image/png", name: "receipt.png" }, "payment_proof").done.catch(
      (caught: unknown) => caught,
    );
    expect(uploadFile).not.toHaveBeenCalled();
    expect(artworkErrorMessage(error)).toMatch(/^This file is 16 MB\. The limit for this upload is 15 MB\. Choose a smaller photo/);
  });

  it("refuses an empty file without sending it", async () => {
    const error = await startUpload(pdf(0), "artwork").done.catch((caught: unknown) => caught);
    expect(uploadFile).not.toHaveBeenCalled();
    expect(artworkErrorMessage(error)).toMatch(/empty/);
  });

  it("weighs a file the picker gave no size for, and refuses it when it is over", async () => {
    mockGetInfo.mockResolvedValueOnce({ exists: true, isDirectory: false, size: 150_000_000 });
    const error = await startUpload(pdf(null), "artwork").done.catch((caught: unknown) => caught);
    expect(mockGetInfo).toHaveBeenCalledWith("file:///poster.pdf");
    expect(uploadFile).not.toHaveBeenCalled();
    expect(artworkErrorMessage(error)).toMatch(/^This file is 150 MB\. The limit for this upload is 100 MB\./);
  });

  it("sends a file nobody could weigh, with a transfer budget fit for the largest one", async () => {
    answers(stored("file_unknown"));
    await startUpload(pdf(null), "artwork").done;
    expect(uploadFile.mock.calls[0][3]).toMatchObject({ totalMs: 4_531_861, checkMs: 150_000, stallMs: 45_000 });
  });

  it("budgets a weighed 30 MB file by its own size, not the 90 s floor", async () => {
    answers(stored("file_30"));
    await startUpload(pdf(30 * MIB), "artwork").done;
    expect(uploadFile.mock.calls[0][0]).toMatchObject({ size: 30 * MIB });
    expect(uploadFile.mock.calls[0][3]?.totalMs).toBe(1_440_000);
  });

  it("says GRIDGO's 413 with this file's size beside GRIDGO's limit", async () => {
    answers(new api.ApiError(413, { error: "file_too_large", maxBytes: 20 * MIB, maxMiB: 20, purpose: "artwork" }));
    const error = await startUpload(pdf(42 * MIB), "artwork").done.catch((caught: unknown) => caught);
    expect(isLocalRefusal(error)).toBe(false);
    expect(artworkErrorMessage(error)).toMatch(/^This file is 42 MB\. The limit for this upload is 20 MB\./);
  });

  it("holds Express to its 64 MB ceiling", async () => {
    const error = await startUpload(pdf(65 * MIB), "artwork", undefined, { maxBytes: 64 * MIB }).done.catch(
      (caught: unknown) => caught,
    );
    expect(uploadFile).not.toHaveBeenCalled();
    expect(artworkErrorMessage(error)).toMatch(/^This file is 65 MB\. The limit for this upload is 64 MB\./);
  });
});

describe("a line that fails", () => {
  it("tries a stall once more with the same key, then gives up", async () => {
    answers(new api.ApiError(0, { error: "upload_stalled" }), new api.ApiError(0, { error: "upload_stalled" }));
    const handle = startUpload(pdf(30 * MIB), "artwork");
    await expect(handle.done).rejects.toMatchObject({ body: { error: "upload_stalled" } });
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(uploadFile.mock.calls[1][3]).toMatchObject({ idempotencyKey: handle.key });
  });

  it("keeps the file and key through a dropped connection, and the retry gets GRIDGO's replay", async () => {
    answers(new ConnectionError("upload: network error"));
    const first = startUpload(pdf(30 * MIB), "artwork");
    const dropped = await first.done.catch((caught: unknown) => caught);
    expect(artworkErrorMessage(dropped)).toMatch(/connection dropped/i);

    answers(stored("file_replayed"));
    const again = startUpload(pdf(30 * MIB), "artwork", undefined, { idempotencyKey: first.key });
    await expect(again.done).resolves.toMatchObject({ fileId: "file_replayed" });
    expect(uploadFile.mock.calls[1][0]).toEqual(uploadFile.mock.calls[0][0]);
    expect(uploadFile.mock.calls[1][3]).toMatchObject({ idempotencyKey: first.key });
  });

  it("does not resend on its own after the bytes arrived unconfirmed", async () => {
    answers(new api.ApiError(524, { error: "upload_unconfirmed" }));
    await expect(startUpload(pdf(30 * MIB), "artwork").done).rejects.toMatchObject({ body: { error: "upload_unconfirmed" } });
    expect(uploadFile).toHaveBeenCalledTimes(1);
  });

  it("starts a spent key over under a fresh one, once", async () => {
    answers(new api.ApiError(409, { error: "idempotency_file_unavailable" }), stored("file_new"));
    const handle = startUpload(pdf(1 * MIB), "artwork", undefined, { idempotencyKey: "old-key" });
    await expect(handle.done).resolves.toMatchObject({ fileId: "file_new" });
    const second = uploadFile.mock.calls[1][3]?.idempotencyKey;
    expect(second).toBeTruthy();
    expect(second).not.toBe("old-key");
    expect(handle.key).toBe(second);
  });
});

describe("GRIDGO still finishing an earlier try (409 upload_in_progress)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const inProgress = (retryAfterSeconds: number | null) =>
    new api.ApiError(409, { error: "upload_in_progress", retryAfterSeconds });

  async function flush() {
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
  }

  it("waits at least Retry-After, then asks again with the same key", async () => {
    answers(inProgress(3), stored("file_done"));
    const progress = jest.fn();
    const handle = startUpload(pdf(1 * MIB), "artwork", progress, { idempotencyKey: "key-wait" });
    await flush();
    expect(uploadFile).toHaveBeenCalledTimes(1);
    // Shown as checking while it waits: the earlier bytes are with GRIDGO.
    expect(progress).toHaveBeenLastCalledWith(1);
    jest.advanceTimersByTime(2_999);
    await flush();
    expect(uploadFile).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await flush();
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(uploadFile.mock.calls[1][3]).toMatchObject({ idempotencyKey: "key-wait" });
    await expect(handle.done).resolves.toMatchObject({ fileId: "file_done" });
  });

  it("stops asking after a few tries and says so", async () => {
    answers(inProgress(1), inProgress(1), inProgress(1), inProgress(1));
    const handle = startUpload(pdf(1 * MIB), "artwork");
    const outcome = handle.done.catch((caught: unknown) => caught);
    for (let i = 0; i < 4; i += 1) {
      await flush();
      jest.advanceTimersByTime(10_000);
    }
    const error = await outcome;
    expect(uploadFile).toHaveBeenCalledTimes(4);
    expect(artworkErrorMessage(error)).toMatch(/still saving this file from your last try/);
  });

  it("cancel ends the wait at once and sends nothing more", async () => {
    answers(inProgress(30));
    const handle = startUpload(pdf(1 * MIB), "artwork");
    await flush();
    handle.cancel();
    await expect(handle.done).rejects.toMatchObject({ body: { error: "upload_cancelled" } });
    jest.advanceTimersByTime(60_000);
    await flush();
    expect(uploadFile).toHaveBeenCalledTimes(1);
  });
});

it("cancel mid-upload stops the transfer and does not retry it", async () => {
  const cancel = jest.fn();
  let fail: (error: unknown) => void = () => undefined;
  uploadFile.mockImplementationOnce(() => ({
    done: new Promise<api.StoredFile>((_, reject) => {
      fail = reject;
    }),
    cancel: () => {
      cancel();
      fail(new api.ApiError(0, { error: "upload_cancelled" }));
    },
  }));
  const handle = startUpload(pdf(30 * MIB), "artwork");
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
  handle.cancel();
  await expect(handle.done).rejects.toMatchObject({ body: { error: "upload_cancelled" } });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(uploadFile).toHaveBeenCalledTimes(1);
});

it("runs two uploads at once on their own keys", async () => {
  uploadFile.mockImplementation((asset) => ({
    done: Promise.resolve(stored(asset.name === "a.pdf" ? "file_a" : "file_b")),
    cancel: jest.fn(),
  }));
  const a = startUpload(pdf(40 * MIB, "a.pdf"), "artwork");
  const b = startUpload(pdf(35 * MIB, "b.pdf"), "artwork");
  await expect(Promise.all([a.done, b.done])).resolves.toEqual([{ fileId: "file_a" }, { fileId: "file_b" }]);
  expect(a.key).not.toBe(b.key);
  const keys = uploadFile.mock.calls.map((call) => [call[0].name, call[3]?.idempotencyKey]);
  expect(keys).toEqual(expect.arrayContaining([["a.pdf", a.key], ["b.pdf", b.key]]));
});
