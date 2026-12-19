import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { cancelFromPriceReads, fromKey, useExpress } from "@/store/express";
import { WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(),
  readExpressPrinters: jest.fn(),
}));

const prepare = api.prepareExpressPreview as jest.MockedFunction<typeof api.prepareExpressPreview>;
const readPrinters = api.readExpressPrinters as jest.MockedFunction<typeof api.readExpressPrinters>;

const PLACE = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const KEY = "k".repeat(64);
const PENDING: api.ExpressPreviewFile = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: KEY, status: "pending" };
const FAILED: api.ExpressPreviewFile = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: KEY, status: "failed" };
const READY: api.ExpressPreviewFile = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: KEY, status: "ready", outputFileId: "file_out", pages: [] };

function seedPreview(previews: Record<string, api.ExpressPreviewFile> = {}) {
  useExpress.getState().reset();
  useExpress.setState({
    step: "preview",
    whoPrints: "on",
    printVersion: 2,
    files: [WHO_PRINTS_FILE],
    prints: [PRINT],
    activeFileId: WHO_PRINTS_FILE.fileId,
    place: PLACE,
    fulfilment: "pickup",
    previews,
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  prepare.mockReset();
  readPrinters.mockReset();
  readPrinters.mockResolvedValue({
    shops: [{ supplierId: "shop_1", selectable: true, price: { totalMinor: 1200 } }],
  } as unknown as api.ExpressPrintersRead);
});

afterEach(() => {
  useExpress.getState().reset();
  jest.useRealTimers();
});

it("shares one preview polling loop between preparePreview and a concurrent loadFromPrice", async () => {
  seedPreview();
  prepare.mockResolvedValueOnce([PENDING]).mockResolvedValueOnce([READY]);

  const previewWork = useExpress.getState().preparePreview();
  const priceWork = useExpress.getState().loadFromPrice([PRINT]);

  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(1);

  await jest.advanceTimersByTimeAsync(150);
  await Promise.all([previewWork, priceWork]);

  expect(prepare).toHaveBeenCalledTimes(2);
  expect(useExpress.getState().previews[specKey(PRINT)]?.status).toBe("ready");
  expect(useExpress.getState().fromPrices[fromKey([PRINT], useExpress.getState())]).toMatchObject({
    status: "ready",
    minor: 1200,
  });
});

it("keeps the shared poll alive when one waiter cancels and aborts only when the last waiter leaves", async () => {
  seedPreview();
  prepare.mockResolvedValueOnce([PENDING]).mockResolvedValueOnce([READY]);

  const previewWork = useExpress.getState().preparePreview();
  const priceWork = useExpress.getState().loadFromPrice([PRINT]);

  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(1);
  const sharedSignal = prepare.mock.calls[0][1];

  // Cancelling only the price comparison leaves preparePreview's shared poll running.
  cancelFromPriceReads();
  await priceWork;
  expect(sharedSignal?.aborted).toBe(false);

  await jest.advanceTimersByTimeAsync(150);
  await previewWork;
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(useExpress.getState().previews[specKey(PRINT)]?.status).toBe("ready");
});

it("shares a retry preview poll with a concurrent loadFromPrice instead of starting a second non-retry poll", async () => {
  seedPreview({ [specKey(PRINT)]: FAILED });
  prepare.mockResolvedValueOnce([PENDING]).mockResolvedValueOnce([READY]);

  const retryWork = useExpress.getState().preparePreview({ retry: true });
  const priceWork = useExpress.getState().loadFromPrice([PRINT]);

  await jest.advanceTimersByTimeAsync(0);
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(prepare.mock.calls[0][0]).toMatchObject({ retry: true });

  await jest.advanceTimersByTimeAsync(150);
  await Promise.all([retryWork, priceWork]);

  expect(prepare).toHaveBeenCalledTimes(2);
  expect(useExpress.getState().previews[specKey(PRINT)]?.status).toBe("ready");
});
