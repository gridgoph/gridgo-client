import * as api from "@/lib/api";
import { artworkErrorMessage } from "@/lib/artworkUpload";
import { setLiveOwner } from "@/lib/live";

// What each answer to `POST /files` means (gridgo-api#520): a replay is a
// stored file, a 413 is GRIDGO's limit or the network's, a 524 is a file that
// may well be stored, and GRIDGO checking a sent file has its own clock.

class Xhr {
  static all: Xhr[] = [];
  status = 0;
  response = "";
  headers: Record<string, string> = {};
  upload = { onprogress: null as ((event: ProgressEvent) => void) | null };
  onload: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open = jest.fn();
  setRequestHeader = jest.fn();
  send = jest.fn();
  abort = jest.fn(() => this.onabort?.());
  getResponseHeader = (name: string) => this.headers[name.toLowerCase()] ?? null;
  constructor() {
    Xhr.all.push(this);
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total } as ProgressEvent);
  }
  answer(status: number, body: unknown, headers: Record<string, string> = {}) {
    this.status = status;
    this.headers = headers;
    this.response = typeof body === "string" ? body : JSON.stringify(body);
    this.onload?.();
  }
}

const originalXhr = global.XMLHttpRequest;
const asset = { uri: "file://poster.pdf", name: "poster.pdf", mimeType: "application/pdf" };
const MIB = 1024 * 1024;

async function settle() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

function header(xhr: Xhr, name: string): string | undefined {
  return xhr.setRequestHeader.mock.calls.find(([key]) => key === name)?.[1];
}

beforeEach(() => {
  Xhr.all = [];
  global.XMLHttpRequest = Xhr as unknown as typeof XMLHttpRequest;
  setLiveOwner("account-a");
  api.setToken("tok_test");
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  global.XMLHttpRequest = originalXhr;
  setLiveOwner(null);
  api.setToken(null);
});

it("takes a 200 replay of the same key as the stored file", async () => {
  const upload = api.uploadFile(asset, "artwork", undefined, { idempotencyKey: "key-1" });
  await settle();
  Xhr.all[0].answer(200, { file: { fileId: "file_original" } });
  await expect(upload.done).resolves.toMatchObject({ fileId: "file_original" });
});

it("never takes a 200 without a file id as success", async () => {
  const upload = api.uploadFile(asset, "artwork");
  await settle();
  Xhr.all[0].answer(200, { ok: true });
  await expect(upload.done).rejects.toMatchObject({ body: { error: "file_metadata_invalid" } });
});

it("keeps maxBytes from GRIDGO's JSON 413", async () => {
  const upload = api.uploadFile(asset, "artwork");
  await settle();
  Xhr.all[0].answer(413, { error: "file_too_large", maxBytes: 20 * MIB, maxMiB: 20, purpose: "artwork" });
  const error = await upload.done.catch((caught: unknown) => caught);
  expect(error).toMatchObject({ status: 413, body: { error: "file_too_large", maxBytes: 20 * MIB } });
  expect(artworkErrorMessage(error)).toMatch(/^This file is over the 20 MB limit for this upload\./);
});

it("names a 413 with no API body as the network's refusal, not a validation failure", async () => {
  const upload = api.uploadFile(asset, "artwork");
  await settle();
  Xhr.all[0].answer(413, "<html><body>413 Request Entity Too Large</body></html>");
  const error = await upload.done.catch((caught: unknown) => caught);
  expect(error).toMatchObject({ status: 413, body: { error: api.UPLOAD_PROXY_TOO_LARGE } });
  expect(artworkErrorMessage(error)).toMatch(/network turned this file away.*under 95 MB.*design link/);
});

it("calls an edge 524 unconfirmed: every byte arrived and the file may be stored", async () => {
  const upload = api.uploadFile(asset, "artwork");
  await settle();
  Xhr.all[0].progress(100, 100);
  Xhr.all[0].answer(524, "<html>A timeout occurred</html>");
  const error = await upload.done.catch((caught: unknown) => caught);
  expect(error).toMatchObject({ status: 524, body: { error: "upload_unconfirmed" } });
  expect(artworkErrorMessage(error)).toMatch(/kept — try again and it will not be saved twice/);
});

it("carries Retry-After on 409 upload_in_progress", async () => {
  const upload = api.uploadFile(asset, "artwork", undefined, { idempotencyKey: "key-2" });
  await settle();
  Xhr.all[0].answer(409, { error: "upload_in_progress" }, { "retry-after": "3" });
  await expect(upload.done).rejects.toMatchObject({
    status: 409,
    body: { error: "upload_in_progress", retryAfterSeconds: 3 },
  });
});

describe("the check clock", () => {
  const clocks = { stallMs: 45_000, totalMs: 90_000, checkMs: 150_000 };

  it("starts when the last byte leaves, and replaces the transfer budget", async () => {
    const upload = api.uploadFile(asset, "artwork", undefined, clocks);
    await settle();
    Xhr.all[0].progress(50, 100);
    jest.advanceTimersByTime(40_000);
    Xhr.all[0].progress(100, 100);
    // Past the transfer budget (90 s from the start): GRIDGO is checking, not slow.
    jest.advanceTimersByTime(149_000);
    expect(Xhr.all[0].abort).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_001);
    await expect(upload.done).rejects.toMatchObject({ status: 0, body: { error: "upload_unconfirmed" } });
  });

  it("is never a stall: a quiet line after the last byte is GRIDGO reading the file", async () => {
    const upload = api.uploadFile(asset, "artwork", undefined, clocks);
    await settle();
    Xhr.all[0].progress(100, 100);
    jest.advanceTimersByTime(100_000);
    Xhr.all[0].answer(201, { file: { fileId: "file_checked" } });
    await expect(upload.done).resolves.toMatchObject({ fileId: "file_checked" });
  });

  it("still lets the transfer budget end a line that never finished sending", async () => {
    const upload = api.uploadFile(asset, "artwork", undefined, { ...clocks, stallMs: 0 });
    await settle();
    Xhr.all[0].progress(10, 100);
    jest.advanceTimersByTime(90_001);
    await expect(upload.done).rejects.toMatchObject({ body: { error: "upload_timeout" } });
  });
});

it("cancels mid-upload", async () => {
  const upload = api.uploadFile(asset, "artwork");
  await settle();
  Xhr.all[0].progress(30, 100);
  upload.cancel();
  await expect(upload.done).rejects.toMatchObject({ status: 0, body: { error: "upload_cancelled" } });
});

it("keeps two uploads at once apart: their own keys, progress and answers", async () => {
  const progressA = jest.fn();
  const progressB = jest.fn();
  const a = api.uploadFile(asset, "artwork", progressA, { idempotencyKey: "key-a", stallMs: 45_000 });
  const b = api.uploadFile({ ...asset, uri: "file://menu.pdf", name: "menu.pdf" }, "artwork", progressB, {
    idempotencyKey: "key-b",
    stallMs: 45_000,
  });
  await settle();
  const [first, second] = Xhr.all;
  expect(header(first, "Idempotency-Key")).toBe("key-a");
  expect(header(second, "Idempotency-Key")).toBe("key-b");
  first.progress(40, 100);
  second.progress(90, 100);
  expect(progressA).toHaveBeenLastCalledWith(0.4);
  expect(progressB).toHaveBeenLastCalledWith(0.9);
  // One line stalls; the other is untouched.
  jest.advanceTimersByTime(30_000);
  second.progress(100, 100);
  jest.advanceTimersByTime(15_001);
  await expect(a.done).rejects.toMatchObject({ body: { error: "upload_stalled" } });
  expect(second.abort).not.toHaveBeenCalled();
  second.answer(201, { file: { fileId: "file_b" } });
  await expect(b.done).resolves.toMatchObject({ fileId: "file_b" });
});
