import * as api from "@/lib/api";
import {
  clampScanCopySheets,
  dropOffPaidSubtitle,
  dropOffStepSubtitle,
  dropOffSteps,
  PAPER_ORIGINAL_FILE_ID,
  paperOriginalDefaultPrint,
  paperOriginalSyntheticFile,
  SCAN_COPY_SIZES,
  scanCopyOn,
  scanCopyRequestBody,
  scanCopyShopToExpressShop,
} from "@/lib/scanCopy";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  readScanCopyShops: jest.fn(),
  readExpressPrinters: jest.fn(),
}));

afterEach(() => {
  useExpress.getState().reset();
  jest.clearAllMocks();
});

describe("lib/scanCopy", () => {
  it("gates Scan and copy behind settings.scanAndCopy.enabled (default off)", () => {
    expect(scanCopyOn(null)).toBe(false);
    expect(scanCopyOn({})).toBe(false);
    expect(scanCopyOn({ scanAndCopy: { enabled: false, minimumScanFeeMinor: 500 } })).toBe(false);
    expect(scanCopyOn({ scanAndCopy: { enabled: true, minimumScanFeeMinor: 500 } })).toBe(true);
  });

  it("offers the six required original sizes and maps sheets to synthetic file pages", () => {
    expect(SCAN_COPY_SIZES.map((s) => s.label)).toEqual([
      "A4",
      "A3",
      "A1",
      "20 × 30 in",
      "24 × 36 in",
      "Other",
    ]);
    const original = { size: "a1" as const, sheets: 3, scheduledDate: null };
    const print = paperOriginalDefaultPrint(original);
    expect(print.fileId).toBe(PAPER_ORIGINAL_FILE_ID);
    expect(print.product).toBe("plans");
    expect(print.planSize).toBe("a1");

    const file = paperOriginalSyntheticFile(original);
    expect(file.detected?.pageCount).toBe(3);
    expect(clampScanCopySheets(0)).toBe(1);
    expect(clampScanCopySheets(999)).toBe(500);
  });

  it("maps POST /scan-copy/shops cards to ExpressShop with scan-fee-inclusive totals", () => {
    const shop: api.ScanCopyShop = {
      supplierId: "sup_1",
      supplierServiceId: "svc_1",
      catalogItemId: "cat_1",
      verified: true,
      verificationLevel: "verified",
      printerType: "shop",
      name: "Sample Print Hub",
      address: "Ground floor, Sample St., Davao City",
      location: { lat: 7.07, lng: 125.61, label: "Sample St." },
      hoursLabel: "Open until 7:00 PM",
      openUntil: "7:00 PM",
      distanceMeters: 420,
      distanceZone: { key: "nearby", label: "Nearby" },
      zone: { code: "A", key: "nearby", label: "Nearby" },
      deliveryFeeMinor: null,
      walkingTimeMinutes: 6,
      maxScanWidthMm: 610,
      isOpenNow: true,
      selectable: true,
      rating: { average: 4.9, count: 42 },
      jobsAhead: 1,
      readyNote: "Same-day ready time set after drop-off",
      quote: {
        status: "priced",
        sheets: 3,
        copies: 2,
        totalPrints: 6,
        clientItemSubtotalMinor: 28400,
        deliveryFeeMinor: 0,
        totalMinor: 28400,
      },
      price: {
        printingMinor: 28400,
        deliveryFeeMinor: 0,
        totalMinor: 28400,
      },
    };
    const mapped = scanCopyShopToExpressShop(shop);
    expect(mapped.price?.totalMinor).toBe(28400);
    expect(mapped.quote?.totalMinor).toBe(28400);
    expect(mapped.scanCopy?.maxScanWidthMm).toBe(610);
    expect(mapped.scanCopy?.totalPrints).toBe(6);
  });

  it("builds scheduled vs ASAP scan-copy requests and drop-off timeline subtitles", () => {
    const print = paperOriginalDefaultPrint({ size: "a1", sheets: 3, scheduledDate: "2026-12-22" });
    const req = scanCopyRequestBody({
      paperOriginal: { size: "a1", sheets: 3, scheduledDate: "2026-12-22" },
      print: { ...print, copies: 2 },
      fulfilment: "pickup",
      place: { lat: 7.07, lng: 125.61, label: "Davao City", addressId: null },
      sort: "cheapest",
    });
    expect(req.timingMode).toBe("scheduled");
    expect(req.scheduledDate).toBe("2026-12-22");
    expect(req.originalSize).toBe("a1");
    expect(req.sheets).toBe(3);
    expect(req.copies).toBe(2);
    expect(req.sort).toBe("cheapest");

    const order = {
      id: "ord_2419",
      orderType: "scan_copy",
      state: "payment_authorized",
      paymentStatus: "paid",
      paymentMethod: "qr_manual",
      fulfillmentMode: "pickup",
      totalMinor: 28400,
      scanCopy: {
        isPaperOriginal: true,
        badge: "DROP-OFF",
        status: "awaiting_dropoff",
        originalSize: "a1",
        originalSizeLabel: "A1",
        sheets: 3,
        copies: 2,
        totalPrints: 6,
        printPaper: "a1",
        colour: "bw",
        sides: "one",
        timingMode: "asap",
        walletProvider: "GCash",
        paidAt: "2026-12-19T06:00:00.000Z",
        readyBy: "2026-12-19T08:00:00.000Z",
        originalReturned: false,
        dropOffCode: "4821",
        pricing: { sheets: 3, copies: 2, totalPrints: 6, clientTotalMinor: 28400, deliveryFeeMinor: 0 },
      },
    } as unknown as api.Order;

    expect(dropOffPaidSubtitle(order)).toBe("₱284 · GCash");
    expect(dropOffStepSubtitle(order, Date.parse("2026-12-19T06:10:00.000Z"))).toBe(
      "3 sheets, A1. Ready today 4:00 PM after drop-off",
    );
    expect(dropOffSteps(order).map((s) => [s.label, s.state])).toEqual([
      ["Paid", "done"],
      ["Drop off your original", "current"],
      ["Scanning and printing", "upcoming"],
      ["Ready for pickup", "upcoming"],
      ["Original returned to you", "upcoming"],
    ]);
  });

  it("loads Scan & Copy shops via POST /scan-copy/shops instead of Express printers", async () => {
    const readScanCopyShops = api.readScanCopyShops as jest.MockedFunction<typeof api.readScanCopyShops>;
    readScanCopyShops.mockResolvedValue({
      shops: [
        {
          supplierId: "sup_a1",
          supplierServiceId: "svc_a1",
          catalogItemId: "cat_a1",
          verified: true,
          verificationLevel: "verified",
          printerType: "shop",
          name: "Wide Scan Hub",
          address: "Sample St.",
          location: { lat: 7.07, lng: 125.61, label: "Sample St." },
          hoursLabel: "Open until 7:00 PM",
          openUntil: "7:00 PM",
          distanceMeters: 300,
          distanceZone: { key: "nearby", label: "Nearby" },
          zone: { code: "A", key: "nearby", label: "Nearby" },
          deliveryFeeMinor: null,
          walkingTimeMinutes: 4,
          maxScanWidthMm: 610,
          isOpenNow: true,
          selectable: true,
          rating: null,
          jobsAhead: 0,
          readyNote: "Same-day ready time set after drop-off",
          quote: {
            status: "priced",
            sheets: 3,
            copies: 1,
            totalPrints: 3,
            clientItemSubtotalMinor: 28400,
            deliveryFeeMinor: 0,
            totalMinor: 28400,
          },
          price: { printingMinor: 28400, deliveryFeeMinor: 0, totalMinor: 28400 },
        },
      ],
      timingMode: "asap",
      scheduledDate: null,
      originalSize: "a1",
      originalSizeLabel: "A1",
      sheets: 3,
      copies: 1,
    });

    const store = useExpress.getState();
    store.addPaperOriginal("a1");
    store.setPaperSheets(3);
    store.setPlace({ lat: 7.07, lng: 125.61, label: "Davao City", addressId: null });

    await useExpress.getState().loadPrinters();

    expect(readScanCopyShops).toHaveBeenCalledTimes(1);
    expect(api.readExpressPrinters).not.toHaveBeenCalled();
    expect(useExpress.getState().shops).toHaveLength(1);
    expect(useExpress.getState().shops?.[0].name).toBe("Wide Scan Hub");
    expect(useExpress.getState().shops?.[0].price?.totalMinor).toBe(28400);
  });
});
