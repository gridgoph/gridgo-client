import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import {
  PREVIEW_POLL_BACKOFF_MS,
  PREVIEW_POLL_LIMIT,
  PREVIEW_POLL_MS,
  PREVIEW_STALLED,
  previewPollDelayMs,
  useExpress,
} from "@/store/express";
import { WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(),
}));

const prepare = api.prepareExpressPreview as jest.MockedFunction<typeof api.prepareExpressPreview>;
const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const PENDING: api.ExpressPreviewFile = {
  fileId: WHO_PRINTS_FILE.fileId,
  analysisKey: "k".repeat(64),
  status: "pending",
};
const READY: api.ExpressPreviewFile = { ...PENDING, status: "ready", outputFileId: "file_out", pages: [] };

function seedPreparing(file: api.StoredFile = WHO_PRINTS_FILE) {
  const print = defaultPrintV2(file);
  useExpress.getState().reset();
  useExpress.setState({
    step: "printer",
    whoPrints: "on",
    printVersion: 2,
    files: [file],
    prints: [print],
    activeFileId: file.fileId,
    place: { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" },
    fulfilment: "pickup",
    previews: {},
  });
  return print;
}

beforeEach(() => {
  jest.useFakeTimers();
  prepare.mockReset();
});

afterEach(() => {
  useExpress.getState().reset();
  jest.useRealTimers();
});

it("polls POST /express/preview with 150, 250, 400, 750, then 1500 ms backoff and never faster", async () => {
  expect(PREVIEW_POLL_BACKOFF_MS).toEqual([150, 250, 400, 750]);
  expect(PREVIEW_POLL_MS).toBe(1500);
  expect([0, 1, 2, 3, 4, 5, 79].map(previewPollDelayMs)).toEqual([150, 250, 400, 750, 1500, 1500, 1500]);

  seedPreparing();
  prepare.mockResolvedValue([PENDING]);
  const work = useExpress.getState().preparePreview();

  // Initial request goes out immediately.
  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(1);

  // Exact boundary check for every backoff step plus two tail polls.
  const expectedDelays = [150, 250, 400, 750, 1500, 1500];
  for (let i = 0; i < expectedDelays.length; i++) {
    const delay = expectedDelays[i];
    await jest.advanceTimersByTimeAsync(delay - 1);
    expect(prepare).toHaveBeenCalledTimes(i + 1);
    await jest.advanceTimersByTimeAsync(1);
    expect(prepare).toHaveBeenCalledTimes(i + 2);
  }

  // Settles cleanly on the next tail poll (works unchanged against slower APIs).
  prepare.mockResolvedValueOnce([READY]);
  await jest.advanceTimersByTimeAsync(1500);
  await work;
  expect(prepare).toHaveBeenCalledTimes(expectedDelays.length + 2);
  expect(useExpress.getState().previews[specKey(PRINT)]?.status).toBe("ready");
  expect(useExpress.getState().previewError).toBeNull();
});

it("resets the backoff schedule to 150 ms on a setting change or a new print", async () => {
  seedPreparing();
  prepare.mockResolvedValue([PENDING]);

  const first = useExpress.getState().preparePreview();
  // Advance past the entire ramp into the 1500 ms tail (150 + 250 + 400 + 750 = 1550 ms).
  await jest.advanceTimersByTimeAsync(1550);
  expect(prepare).toHaveBeenCalledTimes(5);
  const firstSignal = prepare.mock.calls[4][1];

  // Setting change (paper A4 -> A3) aborts the old poll and restarts at 150 ms.
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" });
  expect(firstSignal?.aborted).toBe(true);
  await first;

  const second = useExpress.getState().preparePreview();
  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(6);
  await jest.advanceTimersByTimeAsync(149);
  expect(prepare).toHaveBeenCalledTimes(6);
  await jest.advanceTimersByTimeAsync(1);
  expect(prepare).toHaveBeenCalledTimes(7);

  // Advance into the tail again, then replace with a new print file.
  await jest.advanceTimersByTimeAsync(250 + 400 + 750);
  expect(prepare).toHaveBeenCalledTimes(10);
  const secondSignal = prepare.mock.calls[9][1];

  const secondFile = { ...WHO_PRINTS_FILE, fileId: "file_2" } as api.StoredFile;
  useExpress.getState().addFile(secondFile);
  expect(secondSignal?.aborted).toBe(true);
  await second;

  const third = useExpress.getState().preparePreview();
  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(11);
  await jest.advanceTimersByTimeAsync(149);
  expect(prepare).toHaveBeenCalledTimes(11);
  await jest.advanceTimersByTimeAsync(1);
  expect(prepare).toHaveBeenCalledTimes(12);

  useExpress.getState().reset();
  await third;
});

it.each(["leave", "reset"] as const)("cancels pending preview polling immediately on %s", async (action) => {
  seedPreparing();
  prepare.mockResolvedValue([PENDING]);

  const work = useExpress.getState().preparePreview();
  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(1);
  const signal = prepare.mock.calls[0][1];

  if (action === "leave") useExpress.getState().leave();
  else useExpress.getState().reset();

  expect(signal?.aborted).toBe(true);
  await jest.advanceTimersByTimeAsync(60_000);
  await work;
  expect(prepare).toHaveBeenCalledTimes(1);
});

it("still stalls after PREVIEW_POLL_LIMIT attempts across backoff plus 1500 ms tail", async () => {
  seedPreparing();
  prepare.mockResolvedValue([PENDING]);

  const work = useExpress.getState().preparePreview();
  for (let attempt = 0; attempt < PREVIEW_POLL_LIMIT; attempt++) {
    await jest.advanceTimersByTimeAsync(previewPollDelayMs(attempt));
  }
  await work;

  expect(prepare).toHaveBeenCalledTimes(PREVIEW_POLL_LIMIT);
  expect(useExpress.getState().previewError).toBe(PREVIEW_STALLED);
});
