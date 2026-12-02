import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { ConnectionError } from "@/lib/connectionError";

// Two clocks on `POST /files`: a line that goes quiet while sending is
// stalled; GRIDGO taking its time once every byte is out is checking, not a
// stall. Only the whole-request budget ends a check.

class Xhr {
  static all: Xhr[] = [];
  status = 0;
  response = "";
  upload = { onprogress: null as ((event: ProgressEvent) => void) | null };
  onload: (() => void) | null = null;
  onabort: (() => void) | null = null;
  open = jest.fn();
  setRequestHeader = jest.fn();
  send = jest.fn();
  abort = jest.fn(() => this.onabort?.());
  constructor() {
    Xhr.all.push(this);
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total } as ProgressEvent);
  }
  answer(status: number, body: unknown) {
    this.status = status;
    this.response = JSON.stringify(body);
    this.onload?.();
  }
}

const originalXhr = global.XMLHttpRequest;
const asset = { uri: "file://flyer.pdf", name: "flyer.pdf", mimeType: "application/pdf" };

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

it("sends the idempotency key it was given", async () => {
  const upload = api.uploadFile(asset, "artwork", undefined, { idempotencyKey: "key-1" });
  await settle();
  expect(header(Xhr.all[0], "Idempotency-Key")).toBe("key-1");
  Xhr.all[0].answer(201, { file: { fileId: "file_1" } });
  await expect(upload.done).resolves.toMatchObject({ fileId: "file_1" });
});

it("calls a line with no progress for the stall time stalled", async () => {
  const upload = api.uploadFile(asset, "artwork", undefined, { stallMs: 30_000, totalMs: 90_000 });
  await settle();
  Xhr.all[0].progress(10, 100);
  jest.advanceTimersByTime(29_000);
  Xhr.all[0].progress(20, 100);
  jest.advanceTimersByTime(29_000);
  expect(Xhr.all[0].abort).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1_001);
  await expect(upload.done).rejects.toMatchObject({ status: 0, body: { error: "upload_stalled" } });
});

it("never calls GRIDGO checking a sent file a stall, only the total budget ends it", async () => {
  const upload = api.uploadFile(asset, "artwork", undefined, { stallMs: 30_000, totalMs: 90_000 });
  await settle();
  Xhr.all[0].progress(100, 100);
  jest.advanceTimersByTime(60_000);
  expect(Xhr.all[0].abort).not.toHaveBeenCalled();
  jest.advanceTimersByTime(30_001);
  await expect(upload.done).rejects.toMatchObject({ status: 0, body: { error: "upload_timeout" } });
});

it("clears both clocks once GRIDGO answers", async () => {
  const upload = api.uploadFile(asset, "artwork", undefined, { stallMs: 30_000, totalMs: 90_000 });
  await settle();
  Xhr.all[0].progress(50, 100);
  Xhr.all[0].answer(201, { file: { fileId: "file_2" } });
  await expect(upload.done).resolves.toMatchObject({ fileId: "file_2" });
  jest.advanceTimersByTime(200_000);
  expect(Xhr.all[0].abort).not.toHaveBeenCalled();
});

it("tells a line lost after every byte went from one lost while sending", async () => {
  const sent = api.uploadFile(asset, "artwork", undefined, { stallMs: 30_000, totalMs: 90_000 });
  await settle();
  Xhr.all[0].progress(100, 100);
  (Xhr.all[0] as unknown as { onerror: () => void }).onerror();
  await expect(sent.done).rejects.toMatchObject({ status: 0, body: { error: "upload_unconfirmed" } });

  const sending = api.uploadFile(asset, "artwork", undefined, { stallMs: 30_000, totalMs: 90_000 });
  await settle();
  Xhr.all[1].progress(40, 100);
  (Xhr.all[1] as unknown as { onerror: () => void }).onerror();
  await expect(sending.done).rejects.toBeInstanceOf(ConnectionError);
});
