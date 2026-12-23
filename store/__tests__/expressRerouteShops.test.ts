import * as api from "@/lib/api";
import { sortShops } from "@/lib/printerMap";
import { printerSearch, retryPrinters, useExpress } from "@/store/express";
import { mapOrder } from "@/test/priceDiscussionFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  readExpressRerouteShops: jest.fn(),
  readExpressPrinters: jest.fn(),
  getFile: jest.fn(),
}));

const FILE = { fileId: "f1", state: "ready", detectedContentType: "application/pdf", detected: { pageCount: 12, pageSize: "A4" } } as api.StoredFile;

function card(overrides: Partial<api.ExpressShop>): api.ExpressShop {
  return {
    supplierId: "shop_x",
    catalogItemIds: [],
    name: "Sample shop",
    address: "Davao",
    location: { lat: 7.07, lng: 125.61 },
    distanceMeters: 900,
    rating: null,
    jobsAhead: 0,
    readyAt: null,
    isNew: false,
    busy: false,
    selectable: true,
    isOpenNow: true,
    openStatus: "open",
    ...overrides,
  } as api.ExpressShop;
}

const NEAR = card({ supplierId: "near", distanceMeters: 300, rating: { average: 4.2, count: 8 }, jobsAhead: 4 });
const FAR = card({ supplierId: "far", distanceMeters: 2400, rating: { average: 4.9, count: 20 }, jobsAhead: 0 });

beforeEach(() => {
  jest.clearAllMocks();
  useExpress.getState().reset();
  jest.mocked(api.getFile).mockResolvedValue(FILE);
});

// Review of #519: a reopened order's "Find a shop myself" reads GRIDGO's own choices for the request.
it("loads the request's own choices on a reopened order with no place on this phone, and never the open search", async () => {
  jest.mocked(api.readExpressRerouteShops).mockResolvedValue({ orderId: "order_1", shops: [FAR, NEAR] });
  expect(await useExpress.getState().startRequestPick(mapOrder(), null)).toBeNull();
  expect(useExpress.getState().rerouteFor).toMatchObject({ orderId: "order_1", scoped: true, excluded: ["shop_a"] });
  await useExpress.getState().loadPrinters();
  expect(api.readExpressRerouteShops).toHaveBeenCalledWith("order_1");
  expect(api.readExpressPrinters).not.toHaveBeenCalled();
  // Nearest first, sorted on the phone.
  expect(useExpress.getState().shops?.map((row) => row.supplierId)).toEqual(["near", "far"]);
  expect(useExpress.getState().printersLoading).toBe(false);
});

it("keeps Try again when the choices do not load", async () => {
  jest.mocked(api.readExpressRerouteShops).mockRejectedValue(new Error("offline"));
  await useExpress.getState().startRequestPick(mapOrder(), null);
  await useExpress.getState().loadPrinters();
  expect(useExpress.getState().shopsError).toBe("Printers could not load. Try again.");
});

it("sorts a list GRIDGO did not sort by the map's own sorts", () => {
  expect(sortShops([FAR, NEAR], "nearest").map((row) => row.supplierId)).toEqual(["near", "far"]);
  expect(sortShops([NEAR, FAR], "top_rated").map((row) => row.supplierId)).toEqual(["far", "near"]);
  expect(sortShops([NEAR, FAR], "fewest_jobs").map((row) => row.supplierId)).toEqual(["far", "near"]);
});

// Review of #547: the route and the step, or two quick Try agains, share one read of the request's choices.
it("sends one read of the request's choices however often it is asked at once", async () => {
  let answer: (value: { orderId: string; shops: api.ExpressShop[] }) => void = () => undefined;
  jest.mocked(api.readExpressRerouteShops).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await useExpress.getState().startRequestPick(mapOrder(), null);
  const first = useExpress.getState().loadPrinters();
  void useExpress.getState().loadPrinters();
  void retryPrinters();
  void retryPrinters();
  expect(api.readExpressRerouteShops).toHaveBeenCalledTimes(1);
  answer({ orderId: "order_1", shops: [NEAR] });
  await first;
  expect(useExpress.getState().shops?.map((row) => row.supplierId)).toEqual(["near"]);
  // Once it answered, Try again reads again.
  void retryPrinters();
  expect(api.readExpressRerouteShops).toHaveBeenCalledTimes(2);
});

// Re-review of #547: "Find a shop myself" closed and reopened for the same order mid-read.
it("reads again for a flow reopened on the same order, and never stays searching", async () => {
  const answers: ((value: { orderId: string; shops: api.ExpressShop[] }) => void)[] = [];
  jest.mocked(api.readExpressRerouteShops).mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  await useExpress.getState().startRequestPick(mapOrder(), null);
  void useExpress.getState().loadPrinters();
  useExpress.getState().reset();
  await useExpress.getState().startRequestPick(mapOrder(), null);
  const reopened = useExpress.getState().loadPrinters();
  expect(api.readExpressRerouteShops).toHaveBeenCalledTimes(2);
  answers[0]({ orderId: "order_1", shops: [FAR] });
  answers[1]({ orderId: "order_1", shops: [NEAR] });
  await reopened;
  expect(printerSearch(useExpress.getState()).status).toBe("answered");
  expect(useExpress.getState().shops?.map((row) => row.supplierId)).toEqual(["near"]);
});

it("keeps the client's own file name, not the prepared copy's", async () => {
  jest.mocked(api.getFile).mockImplementation(async (id) => ({ ...FILE, fileId: id, originalFilename: id === "f1" ? "print-ready.pdf" : "menu.pdf" }));
  const order = mapOrder();
  const settings = order.expressOrder!.printSettings!.map((row) => ({ ...row, fileId: "f1", sourceFileId: "upload" }));
  await useExpress.getState().startRequestPick({ ...order, expressOrder: { ...order.expressOrder!, printSettings: settings } }, null);
  expect(useExpress.getState().files[0]).toMatchObject({ fileId: "f1", originalFilename: "menu.pdf" });
});
