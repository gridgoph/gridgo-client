import { act, renderHook } from "@testing-library/react-native";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { ApiError } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import {
  currentPrinters,
  draftBody,
  pickCurrent,
  PREVIEW_POLL_LIMIT,
  PREVIEW_POLL_MS,
  PREVIEW_STALLED,
  printerPickReady,
  printersBody,
  printsKey,
  readsPrintersOnPreview,
  retryPrinters,
  useExpress,
} from "@/store/express";
import { useSession } from "@/store/session";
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

it("retries the same preparation, ignoring a late pending result from the cancelled poll", async () => {
  seedPreparing();
  let finish!: (files: api.ExpressPreviewFile[]) => void;
  prepare.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValueOnce([READY]);
  const first = useExpress.getState().preparePreview();
  await useExpress.getState().preparePreview();
  expect(prepare.mock.calls[0][1]?.aborted).toBe(true);
  expect(prepare.mock.calls[1][0]).toEqual(prepare.mock.calls[0][0]);
  finish([PENDING]);
  await first;
  expect(useExpress.getState().previews[specKey(PRINT)]).toEqual(READY);
  expect(useExpress.getState().previewError).toBeNull();
});

it("holds a shop already chosen while a change sends its card back to finding its price", async () => {
  seedPreparing();
  const priced = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false }, quote: { totalMinor: 4050 } as never });
  // Chosen on an earlier, priced read; then the print changed and is being prepared again.
  useExpress.setState({ supplierId: "shop_1", chosenShop: priced, tickedKey: null });
  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard()]));
  await useExpress.getState().loadPrinters();

  let state = useExpress.getState();
  expect(state.supplierId).toBe("shop_1");
  expect(state.chosenShop?.pricePending).toBe(true);
  expect(printerPickReady(state)).toBe(false);
  // Even once the pages settle, nothing is drafted on the pending card.
  useExpress.setState({ previews: { [specKey(PRINT)]: READY } });
  expect(draftBody(useExpress.getState())).toBeNull();

  readPrinters.mockResolvedValueOnce(printersRead([priced]));
  await useExpress.getState().loadPrinters();
  state = useExpress.getState();
  expect(state.chosenShop?.price?.totalMinor).toBe(4050);
  expect(printerPickReady(state)).toBe(true);
  expect(draftBody(state)).toMatchObject({ supplierId: "shop_1" });
});

it("keeps the prepared file across step and copy changes, and drops a late answer for different paper", async () => {
  seedPreparing();
  let answer!: (files: api.ExpressPreviewFile[]) => void;
  prepare.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const first = useExpress.getState().preparePreview();
  useExpress.getState().goTo("files");
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { copies: 2 });
  useExpress.getState().goTo("printer");
  answer([READY]);
  await first;
  expect(useExpress.getState().previews[specKey(PRINT)]).toEqual(READY);

  seedPreparing();
  const second = useExpress.getState().preparePreview();
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" });
  answer([READY]);
  await second;
  expect(useExpress.getState().previews[specKey(PRINT)]).toEqual(PENDING);
  expect(prepare).toHaveBeenCalledTimes(2);
});

it("treats a read made for the previous print as absent until the read for this print lands", async () => {
  seedPreparing();
  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard(), pendingCard({ supplierId: "shop_2" })]));
  await useExpress.getState().loadPrinters();
  expect(useExpress.getState().printersFor).toBe(printsKey([PRINT]));
  expect(currentPrinters(useExpress.getState())).toMatchObject({ stale: false });

  // A4 -> A3 on Preview: the 2-shop A4 list is not the A3 list.
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" });
  expect(currentPrinters(useExpress.getState())).toEqual({ printers: null, shops: null, stale: true });

  // Copies change the totals, so they count too; sort and place do not.
  const a3 = useExpress.getState().prints;
  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard()]));
  await useExpress.getState().loadPrinters();
  expect(currentPrinters(useExpress.getState())).toMatchObject({ stale: false, shops: [{ supplierId: "shop_1" }] });
  useExpress.getState().setPrinterSort("cheapest");
  expect(currentPrinters(useExpress.getState()).stale).toBe(false);
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { copies: a3[0].copies + 1 });
  expect(currentPrinters(useExpress.getState()).stale).toBe(true);
});

it("keeps the Pay tab closed while the print is being prepared, even on a priced pick", () => {
  seedPreparing();
  const priced = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });
  useExpress.setState({ supplierId: "shop_1", chosenShop: priced, shops: [priced] });
  expect(printerPickReady(useExpress.getState())).toBe(false);
  useExpress.setState({ previews: { [specKey(PRINT)]: READY } });
  expect(printerPickReady(useExpress.getState())).toBe(true);
});

// Incremental review of #529: a pick is bound to the prints its card was read for.
const pricedCard = (totalMinor: number, overrides: Partial<api.ExpressShop> = {}) =>
  printerCard({ price: { totalMinor, printedPages: 4, perPageMinor: totalMinor / 4, perPageMixed: false }, quote: { totalMinor } as never, ...overrides });

/** A priced shop chosen on "Who prints it?" for the prints as they are now. */
async function pickPriced(totalMinor = 1100) {
  readPrinters.mockResolvedValueOnce(printersRead([pricedCard(totalMinor)]));
  await useExpress.getState().loadPrinters();
  useExpress.getState().chooseShop("shop_1");
  const state = useExpress.getState();
  expect(state.chosenFor).toBe(printsKey(state.prints));
  expect(printerPickReady(state)).toBe(true);
  expect(draftBody(state)).toMatchObject({ supplierId: "shop_1" });
}

function seedSettled(prints = [PRINT], files = [WHO_PRINTS_FILE]) {
  seedPreparing();
  useExpress.setState({
    files,
    prints,
    previews: Object.fromEntries(prints.map((print) => [specKey(print), { ...READY, fileId: print.fileId }])),
  });
}

it("holds Pay and the draft when the copies change, until a read for the new copies prices the pick", async () => {
  seedSettled();
  await pickPriced(1100);

  // Copies keep the prepared pages but change the price.
  expect(readsPrintersOnPreview(useExpress.getState())).toBe(false);
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { copies: 3 });
  let state = useExpress.getState();
  expect(pickCurrent(state)).toBe(false);
  // Changed on Preview: Preview reads the printers again, so Pay can reopen there.
  expect(readsPrintersOnPreview(state)).toBe(true);
  expect(printerPickReady(state)).toBe(false);
  expect(draftBody(state)).toBeNull();

  readPrinters.mockResolvedValueOnce(printersRead([pricedCard(3300)]));
  await useExpress.getState().loadPrinters();
  state = useExpress.getState();
  expect(state.chosenShop?.price?.totalMinor).toBe(3300);
  expect(printerPickReady(state)).toBe(true);
  expect(readsPrintersOnPreview(state)).toBe(false);
  expect(draftBody(state)).toMatchObject({ supplierId: "shop_1" });
});

it("holds the pick when a file is taken off the order", async () => {
  const second = { ...WHO_PRINTS_FILE, fileId: "file_2" } as api.StoredFile;
  seedSettled([PRINT, defaultPrintV2(second)], [WHO_PRINTS_FILE, second]);
  await pickPriced(2200);

  useExpress.getState().removeFile("file_2");
  expect(printerPickReady(useExpress.getState())).toBe(false);
  expect(draftBody(useExpress.getState())).toBeNull();
});

it("drops a read for the previous paper that answers after the change, and prices the pick from the new paper's read", async () => {
  seedSettled();
  await pickPriced(1100);

  // A read for A4 is still out when the client switches to A3.
  let answerOld: (read: api.ExpressPrintersRead) => void = () => {};
  readPrinters.mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)));
  const old = useExpress.getState().loadPrinters();
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" });
  expect(useExpress.getState().printersLoading).toBe(false);
  answerOld(printersRead([pricedCard(999)]));
  await old;

  let state = useExpress.getState();
  expect(state.chosenShop?.price?.totalMinor).toBe(1100);
  expect(state.printersFor).not.toBe(printsKey(state.prints));
  expect(printerPickReady(state)).toBe(false);
  expect(draftBody(state)).toBeNull();

  // The A3 pages are prepared, and the A3 read lands: Pay reopens on its price.
  useExpress.setState({ previews: { [specKey(state.prints[0])]: READY } });
  readPrinters.mockResolvedValueOnce(printersRead([pricedCard(2400)]));
  await useExpress.getState().loadPrinters();
  state = useExpress.getState();
  expect(state.chosenShop?.price?.totalMinor).toBe(2400);
  expect(state.chosenFor).toBe(printsKey(state.prints));
  expect(printerPickReady(state)).toBe(true);
  expect(draftBody(state)).toMatchObject({ supplierId: "shop_1" });
});

it("leaves a pick no printer read made unbound, as before", () => {
  seedSettled();
  useExpress.setState({ printers: null, printersFor: null, shops: [pricedCard(1100)] });
  useExpress.getState().chooseShop("shop_1");
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { copies: 2 });
  expect(useExpress.getState().chosenFor).toBeNull();
  expect(printerPickReady(useExpress.getState())).toBe(true);
});

// Re-check of #529: a pick that comes back pending on Preview still gets its price there.
it("keeps Preview reading a pick that comes back finding its price, once while preparing, then priced", async () => {
  seedSettled();
  await pickPriced(1100);
  useExpress.setState({ step: "preview" });

  // A3 is not prepared yet: the pending read lands with the pick finding its price.
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" });
  const a3 = useExpress.getState().prints[0];
  useExpress.setState({ previews: { [specKey(a3)]: PENDING } });
  expect(readsPrintersOnPreview(useExpress.getState())).toBe(true);
  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard()]));
  await useExpress.getState().loadPrinters();
  let state = useExpress.getState();
  expect(state.chosenFor).toBe(printsKey(state.prints));
  expect(state.chosenShop?.pricePending).toBe(true);
  expect(printerPickReady(state)).toBe(false);
  expect(readsPrintersOnPreview(state)).toBe(true);

  // Another preview poll: the pending read is not sent again.
  useExpress.setState({ previews: { [specKey(a3)]: { ...PENDING } } });
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(2);

  // The pages settle: the priced read follows, and Pay reopens on Preview.
  useExpress.setState({ previews: { [specKey(a3)]: READY } });
  readPrinters.mockResolvedValueOnce(printersRead([pricedCard(2400)]));
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(3);
  expect(readPrinters.mock.calls[2][0]).not.toHaveProperty("allowPendingPreviews");
  state = useExpress.getState();
  expect(state.chosenShop?.price?.totalMinor).toBe(2400);
  expect(printerPickReady(state)).toBe(true);
  expect(readsPrintersOnPreview(state)).toBe(false);
});

it("asks again for a print the client switched away from and back to while its pending read was out", async () => {
  seedPreparing();
  let answerOld: (read: api.ExpressPrintersRead) => void = () => {};
  readPrinters.mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)));
  const old = useExpress.getState().loadPrinters();

  // A -> B -> A before the next read goes out; A's old answer then lands and is dropped.
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" });
  useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { paper: "a4" });
  answerOld(pendingRead([pendingCard()]));
  await old;
  expect(useExpress.getState().printers).toBeNull();

  readPrinters.mockResolvedValueOnce(pendingRead([pendingCard(), pendingCard({ supplierId: "shop_2" })]));
  await useExpress.getState().loadPrinters();
  expect(readPrinters).toHaveBeenCalledTimes(2);
  expect(useExpress.getState().shops?.map((shop) => shop.supplierId)).toEqual(["shop_1", "shop_2"]);
});

it("requests prices immediately when pages settle, then debounces rapid copy changes and gates Pay on the final quote", async () => {
  jest.useFakeTimers();
  try {
    seedPreparing();
    useExpress.setState({
      step: "preview", supplierId: "shop_1", chosenFor: printsKey([PRINT]), chosenShop: pendingCard(),
      printers: pendingRead([pendingCard()]),
    });
    let finishOld!: (value: api.ExpressPrintersRead) => void;
    let finishLast!: (value: api.ExpressPrintersRead) => void;
    readPrinters.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishLast = resolve; }));
    const view = await renderHook(() => useExpressPrinterRead(true));
    await act(async () => useExpress.setState({ previews: { [specKey(PRINT)]: READY } }));
    expect(readPrinters).toHaveBeenCalledTimes(1);
    const originalSignal = readPrinters.mock.calls[0][1];
    for (const copies of [2, 3, 4]) {
      await act(async () => useExpress.getState().changePrint(WHO_PRINTS_FILE.fileId, { copies }));
      await act(async () => jest.advanceTimersByTimeAsync(100));
    }
    expect(originalSignal?.aborted).toBe(true);
    await act(async () => jest.advanceTimersByTimeAsync(349));
    expect(readPrinters).toHaveBeenCalledTimes(1);
    await act(async () => jest.advanceTimersByTimeAsync(1));
    expect(readPrinters).toHaveBeenCalledTimes(2);
    expect(readPrinters.mock.calls[1][0].files[0].copies).toBe(4);
    await act(async () => finishOld(printersRead([pricedCard(1100)])));
    expect(printerPickReady(useExpress.getState())).toBe(false);
    expect(draftBody(useExpress.getState())).toBeNull();
    await act(async () => finishLast(printersRead([pricedCard(4400)])));
    expect(printerPickReady(useExpress.getState())).toBe(true);
    expect(useExpress.getState().chosenShop?.price?.totalMinor).toBe(4400);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it.each(["file edit", "route exit", "step change", "reset", "account switch"])(
  "cancels the comparison's pending poll on %s",
  async (change) => {
    jest.useFakeTimers();
    try {
      useSession.setState({ user: { id: "first-client", role: "client" } as api.User });
      seedPreparing();
      useExpress.setState({ step: "preview" });
      const variant = { ...PRINT, colourMode: "all_bw" as const };
      prepare.mockResolvedValue([PENDING]);
      const work = useExpress.getState().loadFromPrice([variant]);
      await jest.advanceTimersByTimeAsync(0);
      expect(prepare).toHaveBeenCalledTimes(1);
      const signal = prepare.mock.calls[0][1];
      const store = useExpress.getState();
      switch (change) {
        case "file edit": store.changePrint(WHO_PRINTS_FILE.fileId, { paper: "a3" }); break;
        case "route exit": store.leave(); break;
        case "step change": store.goTo("printer"); break;
        case "reset": store.reset(); break;
        case "account switch": useSession.setState({ user: { id: "second-client", role: "client" } as api.User }); break;
      }
      expect(signal?.aborted).toBe(true);
      const stateAtCancel = useExpress.getState();
      await jest.advanceTimersByTimeAsync(60_000);
      await work;
      expect(prepare).toHaveBeenCalledTimes(1);
      expect(readPrinters).not.toHaveBeenCalled();
      expect(useExpress.getState()).toBe(stateAtCancel);
    } finally {
      useSession.setState({ user: null });
      jest.useRealTimers();
    }
  },
);

it("ignores a late comparison response after resetting and reopening the same file", async () => {
  seedPreparing();
  useExpress.setState({ step: "preview" });
  let finish!: (rows: api.ExpressPreviewFile[]) => void;
  prepare.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const first = useExpress.getState().loadFromPrice([PRINT]);
  const signal = prepare.mock.calls[0][1];
  seedPreparing();
  useExpress.setState({ step: "preview" });
  const reopened = useExpress.getState();
  expect(signal?.aborted).toBe(true);
  finish([READY]);
  await first;
  expect(readPrinters).not.toHaveBeenCalled();
  expect(useExpress.getState()).toBe(reopened);
});
