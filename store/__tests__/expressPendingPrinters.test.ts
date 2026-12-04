import * as api from "@/lib/api";
import { ApiError } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { PREVIEW_POLL_LIMIT, PREVIEW_POLL_MS, PREVIEW_STALLED, printersBody, retryPrinters, useExpress } from "@/store/express";
import { printerCard, printersRead, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  readExpressPrinters: jest.fn(),
  prepareExpressPreview: jest.fn(),
}));

const readPrinters = api.readExpressPrinters as jest.MockedFunction<typeof api.readExpressPrinters>;
const prepare = api.prepareExpressPreview as jest.MockedFunction<typeof api.prepareExpressPreview>;

const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const PENDING: api.ExpressPreviewFile = { fileId: WHO_PRINTS_FILE.fileId, analysisKey: "k".repeat(64), status: "pending" };
const READY: api.ExpressPreviewFile = { ...PENDING, status: "ready", outputFileId: "file_out", pages: [] };

/** "Who prints it?" for one document while GRIDGO is still preparing it. */
function seedPreparing() {
  useExpress.getState().reset();
  useExpress.setState({
    step: "printer",
    whoPrints: "on",
    printVersion: 2,
    files: [WHO_PRINTS_FILE],
    prints: [PRINT],
    activeFileId: WHO_PRINTS_FILE.fileId,
    place: { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" },
    fulfilment: "pickup",
    previews: { [specKey(PRINT)]: PENDING },
  });
}

/** The read gridgo-api#543 answers while a file is pending: offering shops, no prices. */
function pendingRead(shops: api.ExpressShop[]): api.ExpressPrintersRead {
  return {
    ...printersRead(shops),
    pricesPending: true,
    pendingPreviews: [{ fileId: WHO_PRINTS_FILE.fileId, analysisKey: "k".repeat(64), status: "pending" }],
  };
}

const pendingCard = (overrides: Partial<api.ExpressShop> = {}) =>
  printerCard({ pricePending: true, quote: null, price: null, deliveryMinimumMet: true, ...overrides });

beforeEach(() => {
  readPrinters.mockReset();
  prepare.mockReset();
});

it("lists the offering shops while the preview prepares, then prices them in place once it settles", async () => {
  seedPreparing();
  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard(), pendingCard({ supplierId: "shop_2", name: "Second Print" })]));
  await useExpress.getState().loadPrinters();

  expect(readPrinters).toHaveBeenCalledTimes(1);
  expect(readPrinters.mock.calls[0][0]).toMatchObject({ allowPendingPreviews: true, includeUnavailable: true });
  expect(readPrinters.mock.calls[0][0].files[0]).not.toHaveProperty("previewKey");
  let state = useExpress.getState();
  expect(state.printers?.pricesPending).toBe(true);
  expect(state.shops?.map((shop) => shop.supplierId)).toEqual(["shop_1", "shop_2"]);
  expect(state.whoPrints).toBe("on");

  // Each preview poll changes the previews: the same pending read is not sent again.
  useExpress.setState({ previews: { [specKey(PRINT)]: { ...PENDING } } });
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(1);

  // Prepared: the priced read, keyed to the prepared print, fills the prices in.
  useExpress.setState({ previews: { [specKey(PRINT)]: READY } });
  readPrinters.mockResolvedValueOnce(
    printersRead([
      printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } }),
      printerCard({ supplierId: "shop_2", name: "Second Print", price: { totalMinor: 5200, printedPages: 4, perPageMinor: 1200, perPageMixed: false } }),
    ]),
  );
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(2);
  expect(readPrinters.mock.calls[1][0]).not.toHaveProperty("allowPendingPreviews");
  expect(readPrinters.mock.calls[1][0].files[0]).toMatchObject({ previewKey: "k".repeat(64) });
  state = useExpress.getState();
  expect(state.printers?.pricesPending).toBeUndefined();
  expect(state.shops?.map((shop) => shop.price?.totalMinor)).toEqual([4050, 5200]);
});

it("waits for the preview, as before, on a GRIDGO that refuses the pending read with 409", async () => {
  seedPreparing();
  readPrinters.mockRejectedValueOnce(new ApiError(409, { error: "express_preview_pending" }));
  await useExpress.getState().loadPrinters();

  let state = useExpress.getState();
  expect(state.shopsWhilePreparing).toBe(false);
  expect(state.printersLoading).toBe(false);
  // Not an error to show: the printers come once the pages are prepared.
  expect(state.shopsError).toBeNull();
  expect(state.printers).toBeNull();
  expect(printersBody(state)).toBeNull();

  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(1);

  useExpress.setState({ previews: { [specKey(PRINT)]: READY } });
  readPrinters.mockResolvedValueOnce(printersRead([printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } })]));
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(2);
  expect(readPrinters.mock.calls[1][0]).not.toHaveProperty("allowPendingPreviews");
  state = useExpress.getState();
  expect(state.shops?.[0].price?.totalMinor).toBe(4050);
});

it("keeps a failed pending read for Try again, which asks once more", async () => {
  seedPreparing();
  readPrinters.mockRejectedValueOnce(new ApiError(503, { error: "unavailable" }));
  await useExpress.getState().loadPrinters();
  expect(useExpress.getState().shopsError).not.toBeNull();
  // A preview poll does not resend it on its own...
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(1);
  // ...but Try again does.
  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard()]));
  await retryPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(2);
  expect(useExpress.getState().shops).toHaveLength(1);
  expect(useExpress.getState().shopsError).toBeNull();
});

it("says the pages are taking longer, with Try again, when the preview is still pending after every poll", async () => {
  jest.useFakeTimers();
  try {
    seedPreparing();
    prepare.mockResolvedValue([PENDING]);
    const preparing = useExpress.getState().preparePreview();
    for (let poll = 0; poll < PREVIEW_POLL_LIMIT; poll++) await jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS);
    await preparing;
    expect(prepare).toHaveBeenCalledTimes(PREVIEW_POLL_LIMIT);
    expect(useExpress.getState().previewError).toBe(PREVIEW_STALLED);

    // Try again polls the same preparation again and clears the message.
    prepare.mockResolvedValue([READY]);
    await useExpress.getState().preparePreview();
    expect(useExpress.getState().previewError).toBeNull();
    expect(useExpress.getState().previews[specKey(PRINT)]?.status).toBe("ready");
  } finally {
    jest.useRealTimers();
  }
});
