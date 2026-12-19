import * as api from "@/lib/api";
import { holdPrinterReads } from "@/test/heldPrinterReads";
import { choicesKey, defaultPrint, defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import {
  draftBody,
  expressChoices,
  FROM_PRICE_LIMIT_MS,
  fromKey,
  printerQuery,
  printersAnswered,
  printersBody,
  printerSearch,
  PRINTERS_READ_TIMEOUT_MS,
  PRINTERS_SLOW,
  useExpress,
} from "@/store/express";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    readExpressPrinters: jest.fn(),
    listExpressShops: jest.fn(),
    createExpressDraft: jest.fn(),
    getFile: jest.fn(),
    applyCartVoucher: jest.fn(),
    removeCartVoucher: jest.fn(),
  };
});

const FILE: api.StoredFile = {
  fileId: "file_1",
  state: "ready",
  detectedContentType: "application/pdf",
  detected: { pageCount: 4, pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 },
} as api.StoredFile;

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };

function card(overrides: Partial<api.ExpressShop> = {}): api.ExpressShop {
  return {
    supplierId: "shop_1",
    catalogItemIds: ["item_1"],
    name: "Corner Print",
    address: "Davao",
    location: { lat: 7.07, lng: 125.61 },
    distanceMeters: 900,
    rating: null,
    jobsAhead: 0,
    readyAt: "2026-11-24T06:00:00.000Z",
    isNew: false,
    busy: false,
    selectable: true,
    isOpenNow: true,
    openStatus: "open",
    ...overrides,
  };
}

function read(shops: api.ExpressShop[], expandedZones: string[] = []): api.ExpressPrintersRead {
  return { shops, sort: "nearby", expanded: expandedZones.length > 0, expandedZones, expansionReason: null, fareBands: [] };
}

// The whole-file settings that released apps send (printVersion 1); the per-page flow is below.
function seed(overrides: Partial<ReturnType<typeof useExpress.getState>> = {}) {
  useExpress.setState({ files: [FILE], prints: [defaultPrint(FILE)], place: HOME, step: "printer", printVersion: 1, ...overrides });
}

beforeEach(() => {
  jest.clearAllMocks();
  useExpress.getState().reset();
});

describe("the printer read", () => {
  it("sends the preview's files without a shop, with the map's sort, filtering on the phone", async () => {
    seed({ printerSort: "fastest", verifiedOnly: true });
    jest.mocked(api.readExpressPrinters).mockResolvedValue(read([card()]));
    await useExpress.getState().loadPrinters();
    const body = jest.mocked(api.readExpressPrinters).mock.calls[0][0];
    expect(body).toMatchObject({ fulfillmentMode: "pickup", sort: "ready_soonest", shopsOnly: false, verifiedOnly: false });
    expect(body.files[0]).not.toHaveProperty("catalogItemId");
    expect(body).not.toHaveProperty("supplierId");
    expect(useExpress.getState()).toMatchObject({ whoPrints: "on", shops: [card()] });
  });

  it("sends the drop-off for delivery, and waits for a saved place", () => {
    seed({ fulfilment: "delivery", place: { ...HOME, addressId: null } });
    expect(printersBody(useExpress.getState())).toBeNull();
    seed({ fulfilment: "delivery" });
    expect(printersBody(useExpress.getState())).toMatchObject({ dropoff: { lat: 7.07, lng: 125.61, label: "Home" } });
  });

  it("reads an older saved sort as the map's nearest match, and starts on Nearest", () => {
    seed({ printerSort: "lowest_price" });
    expect(printersBody(useExpress.getState())?.sort).toBe("cheapest");
    useExpress.getState().reset();
    seed({});
    expect(printersBody(useExpress.getState())?.sort).toBe("nearest");
  });

  it("steps aside on an API without the printer choice and keeps today's shop list", async () => {
    seed({ step: "printer", prints: [{ ...defaultPrint(FILE), paper: "a3" }] });
    jest.mocked(api.readExpressPrinters).mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
    jest.mocked(api.listExpressShops).mockResolvedValue([card()]);
    await useExpress.getState().loadPrinters();
    const state = useExpress.getState();
    expect(state).toMatchObject({ whoPrints: "off", fareLimit: null, step: "pay", supplierId: "shop_1" });
    // A3 needs the printer choice, so it goes back to A4.
    expect(state.prints[0].paper).toBe("a4");
    expect(api.listExpressShops).toHaveBeenCalled();
  });

  it("keeps the flow on a passing failure", async () => {
    seed();
    jest.mocked(api.readExpressPrinters).mockRejectedValue(new api.ApiError(500, { error: "boom" }));
    await useExpress.getState().loadPrinters();
    expect(useExpress.getState().whoPrints).toBe("unknown");
    expect(useExpress.getState().shopsError).toBeTruthy();
  });

  // gridgo-client#498: approved shops that cannot take this job come back
  // greyed, after the rest. Asked for, kept on the read, never a choice.
  it("asks for greyed shops and keeps them out of the printers anyone can pick", async () => {
    seed();
    const greyed = card({ supplierId: "shop_off", expressAvailable: false, unavailableReason: "express_off", selectable: false });
    jest.mocked(api.readExpressPrinters).mockResolvedValue(read([card(), greyed]));
    await useExpress.getState().loadPrinters();
    expect(jest.mocked(api.readExpressPrinters).mock.calls[0][0]).toMatchObject({ includeUnavailable: true });
    expect(useExpress.getState().shops).toEqual([card()]);
    expect(useExpress.getState().printers?.shops).toEqual([card(), greyed]);
  });

  it("lets a picked printer go once it can no longer take the job", async () => {
    seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card() });
    jest.mocked(api.readExpressPrinters).mockResolvedValue(read([card({ expressAvailable: false, unavailableReason: "express_off" })]));
    await useExpress.getState().loadPrinters();
    expect(useExpress.getState()).toMatchObject({ supplierId: null, chosenShop: null, shops: [] });
  });

  // gridgo-client#546: a list read from another place is not this map's answer.
  it("records where it read from, so a new place is still being looked for", async () => {
    seed();
    jest.mocked(api.readExpressPrinters).mockResolvedValue(read([card()]));
    await useExpress.getState().loadPrinters();
    expect(useExpress.getState().printersQuery).toBe(printerQuery(useExpress.getState()));
    expect(printersAnswered(useExpress.getState())).toBe(true);
    useExpress.setState({ place: { ...HOME, lat: 7.1, addressId: "addr_2" } });
    expect(printersAnswered(useExpress.getState())).toBe(false);
    useExpress.setState({ place: HOME, fulfilment: "delivery" });
    expect(printersAnswered(useExpress.getState())).toBe(false);
    useExpress.setState({ fulfilment: "pickup", printerSort: "cheapest" });
    expect(printersAnswered(useExpress.getState())).toBe(false);
    useExpress.setState({ printerSort: "nearest" });
    expect(printersAnswered(useExpress.getState())).toBe(true);
  });

  it("says a read that never answers is slow, with nothing to count", async () => {
    jest.useFakeTimers();
    try {
      seed();
      jest.mocked(api.readExpressPrinters).mockImplementation(
        (_body, signal) =>
          new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new Error("aborted")))),
      );
      const loading = useExpress.getState().loadPrinters();
      expect(useExpress.getState().printersLoading).toBe(true);
      jest.advanceTimersByTime(PRINTERS_READ_TIMEOUT_MS);
      await loading;
      expect(useExpress.getState()).toMatchObject({ printersLoading: false, shopsError: PRINTERS_SLOW, printers: null });
    } finally {
      jest.useRealTimers();
    }
  });

  // Review of #547: an old read must not land between a change and the read that replaces it.
  describe("a read for inputs that changed before its replacement started", () => {
    function pickedAndOut() {
      seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card() });
      const reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
      void useExpress.getState().loadPrinters();
      expect(printerSearch(useExpress.getState()).status).toBe("searching");
      return reads;
    }

    it("is dropped the moment the sort changes, and cannot let go of the pick", async () => {
      const reads = pickedAndOut();
      useExpress.getState().setPrinterSort("cheapest");
      expect(reads[0].aborted).toBe(true);
      // The old answer says the pick can no longer take it: landing, it would have let it go.
      reads[0].resolve(read([card({ expressAvailable: false, unavailableReason: "express_off" })]));
      await Promise.resolve();
      expect(useExpress.getState()).toMatchObject({ supplierId: "shop_1", printers: null, printersLoading: false, printerRequest: null });
      expect(printerSearch(useExpress.getState()).status).toBe("searching");
    });

    it("publishes no error once the place has changed", async () => {
      const reads = pickedAndOut();
      useExpress.getState().setPlace({ ...HOME, lat: 7.1, addressId: "addr_2" });
      reads[0].reject(new api.ApiError(500, { error: "boom" }));
      await Promise.resolve();
      expect(useExpress.getState()).toMatchObject({ shopsError: null, printerRequest: null });
    });

    it("cannot overwrite the replacement's answer when it settles after it", async () => {
      const reads = pickedAndOut();
      useExpress.getState().setPrinterSort("cheapest");
      const replacement = useExpress.getState().loadPrinters();
      expect(reads).toHaveLength(2);
      reads[1].resolve(read([card()]));
      await replacement;
      reads[0].resolve(read([]));
      await Promise.resolve();
      expect(useExpress.getState().shops).toEqual([card()]);
      expect(printerSearch(useExpress.getState()).status).toBe("answered");
    });
  });

  it("sends one read for the same inputs however often it is asked", async () => {
    seed();
    const reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
    void useExpress.getState().loadPrinters();
    void useExpress.getState().loadPrinters();
    expect(reads).toHaveLength(1);
  });

  it("lets a picked printer go once it closed", async () => {
    seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card() });
    jest.mocked(api.readExpressPrinters).mockResolvedValue(read([card({ selectable: false, openStatus: "closed" })]));
    await useExpress.getState().loadPrinters();
    expect(useExpress.getState()).toMatchObject({ supplierId: null, chosenShop: null });
  });
});

describe("drafts", () => {
  it("Just print it sends the selection and fare limit, never a shop", () => {
    seed({ whoPrints: "on", fareLimit: "up_to_149", supplierId: "shop_9" });
    const body = draftBody(useExpress.getState());
    expect(body).toMatchObject({ selection: "just_print_it", fareLimit: "up_to_149" });
    expect(body).not.toHaveProperty("supplierId");
  });

  it("Just print it obeys Shops only and Verified only, and a filter change makes a new draft", () => {
    seed({ whoPrints: "on", fareLimit: "nearby", shopsOnly: true });
    expect(draftBody(useExpress.getState())).toMatchObject({ selection: "just_print_it", shopsOnly: true });
    expect(draftBody(useExpress.getState())).not.toHaveProperty("verifiedOnly");
    const before = choicesKey(expressChoices(useExpress.getState()));
    useExpress.getState().setFilter("verifiedOnly", true);
    expect(draftBody(useExpress.getState())).toMatchObject({ shopsOnly: true, verifiedOnly: true });
    expect(choicesKey(expressChoices(useExpress.getState()))).not.toBe(before);
  });

  it("a manual pick is not re-drafted by a filter change", () => {
    seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card() });
    const before = choicesKey(expressChoices(useExpress.getState()));
    useExpress.getState().setFilter("shopsOnly", true);
    expect(choicesKey(expressChoices(useExpress.getState()))).toBe(before);
    expect(draftBody(useExpress.getState())).not.toHaveProperty("shopsOnly");
  });

  it("does not let GRIDGO pick before the API has said it can", () => {
    seed({ whoPrints: "unknown", fareLimit: "nearby" });
    expect(draftBody(useExpress.getState())).toBeNull();
  });

  it("never lets GRIDGO pick for A3", () => {
    seed({ whoPrints: "on", fareLimit: "nearby", prints: [{ ...defaultPrint(FILE), paper: "a3" }] });
    expect(draftBody(useExpress.getState())).toBeNull();
  });

  it("a picked card is drafted with its own listing, even when a later sort hides it", () => {
    seed({ whoPrints: "on" });
    useExpress.getState().chooseShop("shop_2", card({ supplierId: "shop_2", catalogItemIds: ["item_2"] }));
    useExpress.setState({ shops: [card()] });
    const body = draftBody(useExpress.getState());
    expect(useExpress.getState().fareLimit).toBeNull();
    expect(body).toMatchObject({ supplierId: "shop_2" });
    expect(body?.files[0].catalogItemId).toBe("item_2");
  });

  it("lets GRIDGO choose among a shop's listings, so an A4 file never goes out on its Short listing", () => {
    seed({ whoPrints: "on" });
    useExpress.getState().chooseShop("shop_3", card({ supplierId: "shop_3", catalogItemIds: ["short_bw", "a4_bw", "a4_colour"] }));
    const body = draftBody(useExpress.getState());
    expect(body).toMatchObject({ supplierId: "shop_3" });
    expect(body?.files[0]).not.toHaveProperty("catalogItemId");
  });

  it("says plainly when no printer fits the fare limit", async () => {
    seed({ whoPrints: "on", fareLimit: "nearby" });
    jest.mocked(api.createExpressDraft).mockRejectedValue(new api.ApiError(409, { error: "express_shop_unavailable" }));
    await useExpress.getState().refreshDraft();
    const draft = useExpress.getState().draft;
    expect(draft.status).toBe("error");
    expect(draft.status === "error" && draft.message).toMatch(/No open printer fits that fare limit/);
  });

  // Redmi check, 19 Dec 2026: a PNG the shop's listing does not take read as a generic refusal.
  it("says the file type is not accepted, and what to add, when the picked shop refuses it", async () => {
    const png = { ...FILE, detectedContentType: "image/png" } as api.StoredFile;
    seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card(), files: [png], prints: [defaultPrint(png)] });
    jest.mocked(api.createExpressDraft).mockRejectedValue(new api.ApiError(409, {
      error: "artwork_file_format_not_accepted", message: "Choose an artwork file type accepted by this listing.", fileId: png.fileId, field: "artwork",
    }));
    await useExpress.getState().refreshDraft();
    const draft = useExpress.getState().draft;
    expect(draft).toMatchObject({
      status: "error", code: "artwork_file_format_not_accepted",
      message: "This shop doesn't take PNG files. Add a PDF or a Word file instead, or try another shop.",
    });
  });

  it("speaks of the order, not one shop, when GRIDGO was picking the printer", async () => {
    const png = { ...FILE, detectedContentType: "image/png" } as api.StoredFile;
    seed({ whoPrints: "on", fareLimit: "nearby", files: [png], prints: [defaultPrint(png)] });
    jest.mocked(api.createExpressDraft).mockRejectedValue(new api.ApiError(409, { error: "artwork_file_format_not_accepted", fileId: png.fileId }));
    await useExpress.getState().refreshDraft();
    const draft = useExpress.getState().draft;
    expect(draft.status === "error" && draft.message).toBe("This order can't take PNG files. Add a PDF or a Word file instead.");
  });

  it("re-reads printers when a picked printer became unavailable", async () => {
    seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card() });
    jest.mocked(api.createExpressDraft).mockRejectedValue(new api.ApiError(409, { error: "express_shop_unavailable" }));
    jest.mocked(api.readExpressPrinters).mockResolvedValue(read([card()]));
    await useExpress.getState().refreshDraft();
    expect(api.readExpressPrinters).toHaveBeenCalled();
  });
});

describe("re-pick after an A3 decline", () => {
  it("brings the same files and settings back to Who prints it?", async () => {
    jest.mocked(api.getFile).mockResolvedValue(FILE);
    const failure = await useExpress.getState().startRepick({
      fulfillmentMode: "delivery",
      expressOrder: {
        status: "cancelled",
        originalSupplierId: "shop_1",
        currentSupplierId: "shop_1",
        declineCount: 1,
        acceptBy: null,
        events: [],
        refundRequired: false,
        repickRequired: true,
        paymentTiming: "after_acceptance",
        printSettings: [
          {
            fileId: "file_1",
            pages: { total: 4, range: "1-2", printed: 2 },
            copies: 3,
            colour: "colour",
            paper: "a3",
            sides: "two",
            layout: "fit_to_paper",
            note: "Staple",
            acceptedWarnings: ["paper_size_mismatch"],
          },
        ],
      },
    });
    expect(failure).toBeNull();
    const state = useExpress.getState();
    expect(state).toMatchObject({ step: "printer", fulfilment: "delivery", fareLimit: null, files: [FILE] });
    expect(state.prints[0]).toMatchObject({ copies: 3, pageRange: "1-2", paper: "a3", colour: "colour", sides: "two", note: "Staple" });
  });

  it("says so when a file can no longer be opened", async () => {
    jest.mocked(api.getFile).mockRejectedValue(new api.ApiError(404, { error: "file_not_found" }));
    const failure = await useExpress.getState().startRepick({
      fulfillmentMode: "pickup",
      expressOrder: {
        status: "cancelled",
        originalSupplierId: "shop_1",
        currentSupplierId: null,
        declineCount: 1,
        acceptBy: null,
        events: [],
        refundRequired: false,
        printSettings: [{ fileId: "gone", pages: null, copies: 1, colour: "bw", paper: "a3", sides: "one", layout: "fit_to_paper", note: "", acceptedWarnings: [] }],
      },
    });
    expect(failure).toBeTruthy();
  });
});

// DCF1099B: send first, pay after the shop accepts — on every API with the printer choice.
describe("accept-first", () => {
  it("drafts and reads printers as accept-first, with the client's sort", () => {
    seed({ whoPrints: "on", fareLimit: null, supplierId: "shop_1", chosenShop: card(), printerSort: "top_rated" });
    expect(draftBody(useExpress.getState())).toMatchObject({ supplierId: "shop_1", acceptFirst: true, sort: "top_rated" });
    expect(printersBody(useExpress.getState())).toMatchObject({ acceptFirst: true });
  });

  it("keeps paying at checkout on an API without the printer choice", () => {
    seed({ whoPrints: "off", fareLimit: null, supplierId: "shop_1", shops: [card()] });
    const body = draftBody(useExpress.getState());
    expect(body).not.toHaveProperty("acceptFirst");
    expect(body).not.toHaveProperty("sort");
  });

  it("Pick a shop myself opens the request's own files on the printer step, with no draft made", async () => {
    jest.mocked(api.getFile).mockResolvedValue(FILE);
    const failure = await useExpress.getState().startRequestPick(
      {
        id: "order_2",
        fulfillmentMode: "pickup",
        expressOrder: {
          printSettings: [{ fileId: "file_1", pages: null, copies: 2, colour: "bw", paper: "a4", sides: "one", layout: "fit_to_paper", note: "", acceptedWarnings: [] }],
          request: { requestId: "order_1", attempt: 2, previousOrderId: "order_1", nextOrderId: null, shopInRound: 2, shopsPerRound: 3 },
        } as unknown as api.ExpressOrder,
      },
      HOME,
    );
    expect(failure).toBeNull();
    expect(useExpress.getState()).toMatchObject({
      step: "printer",
      fareLimit: null,
      place: HOME,
      rerouteFor: { orderId: "order_2", requestId: "order_1" },
    });
    expect(useExpress.getState().prints[0]).toMatchObject({ fileId: "file_1", copies: 2 });
    useExpress.setState({ whoPrints: "on", supplierId: "shop_1", chosenShop: card() });
    await useExpress.getState().refreshDraft();
    expect(api.createExpressDraft).not.toHaveBeenCalled();
  });
});

describe("the per-page preview (CEB14BA0)", () => {
  it("waits for GRIDGO's prepared print, then sends its key with the per-page settings", () => {
    const print = { ...defaultPrintV2(FILE), colourMode: "choose" as const, colourPages: "2" };
    useExpress.setState({ files: [FILE], prints: [print], place: HOME, step: "printer", printVersion: 2 });
    // While it is prepared, only the shops that offer it are asked for (gridgo-api#543).
    expect(printersBody(useExpress.getState())).toMatchObject({ allowPendingPreviews: true });
    expect(printersBody(useExpress.getState())?.files[0]).not.toHaveProperty("previewKey");
    useExpress.setState({
      previews: { [specKey(print)]: { fileId: "file_1", analysisKey: "k".repeat(64), status: "ready", outputFileId: "file_out", pages: [] } },
    });
    const body = printersBody(useExpress.getState());
    expect(body).toMatchObject({ productType: "documents", acceptFirst: true });
    expect(body?.files[0]).toMatchObject({ printVersion: 2, colourMode: "choose", colourPages: "2", orientation: "auto", previewKey: "k".repeat(64) });
    expect(body?.files[0]).not.toHaveProperty("colour");
    expect(body).not.toHaveProperty("allowPendingPreviews");
  });
});

// Review of #517: a plan card read "from …" for half a minute and more.
describe("a from price that never answers", () => {
  it("reads as could not check after the limit, and a late answer still lands", async () => {
    jest.useFakeTimers();
    try {
      const print = defaultPrintV2(FILE);
      useExpress.setState({
        step: "preview",
        files: [FILE],
        prints: [print],
        place: HOME,
        printVersion: 2,
        previews: { [specKey(print)]: { fileId: "file_1", analysisKey: "k".repeat(64), status: "ready", outputFileId: "file_out", pages: [] } },
      });
      let answer: (value: api.ExpressPrintersRead) => void = () => {};
      jest.mocked(api.readExpressPrinters).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const key = fromKey([print], useExpress.getState());
      const loading = useExpress.getState().loadFromPrice([print]);
      expect(useExpress.getState().fromPrices[key]).toEqual({ status: "loading" });
      jest.advanceTimersByTime(FROM_PRICE_LIMIT_MS);
      expect(useExpress.getState().fromPrices[key]).toEqual({ status: "error" });
      answer(read([card({ quote: { totalMinor: 4050 } } as never)]));
      await loading;
      expect(useExpress.getState().fromPrices[key]).toEqual({ status: "ready", minor: 4050 });
    } finally {
      jest.useRealTimers();
    }
  });
});
