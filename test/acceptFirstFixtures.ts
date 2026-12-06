import * as api from "@/lib/api";
import type { ExpressOrder, ExpressPayOption, Order } from "@/lib/api";
import { printerCard } from "@/test/whoPrintsFixtures";
import { useExpressPayStart } from "@/store/expressPayStart";
import { useQrShown } from "@/store/expressReceipt";
import { useExpressRequest } from "@/store/expressRequest";
import { useExpressShops } from "@/store/expressShops";

/** Invented sample shops, never real ones. */
export const SHOP_A = printerCard({
  supplierId: "shop_a",
  name: "Lantaw Prints",
  distanceMeters: 200,
  rating: { average: 4.8, count: 12 },
  zone: { code: "A", key: "nearby", label: "Nearby" },
});
export const SHOP_B = printerCard({
  supplierId: "shop_b",
  name: "Bayabas Copy",
  distanceMeters: 2600,
  rating: { average: 4.7, count: 9 },
  zone: { code: "B", key: "away", label: "Away" },
});

// Relative to the run, so a rendered countdown has its full window left.
const NOW = Date.now();
export const FIXED_NOW = NOW;
const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();

/** 12 pages × ₱3 + GRIDGO fee ₱7.50 = ₱43.50, the report's own example. */
export const MONEY = {
  printingMinor: 3600,
  extrasMinor: 0,
  gridgoFeeMinor: 750,
  feeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "rate" as const, roundTotalUpToMinor: 50 },
  deliveryFeeMinor: null,
  discountMinor: 0,
  totalMinor: 4350,
  printedPages: 12,
};

export const QR_OPTION: ExpressPayOption = {
  method: "qr_ph",
  available: true,
  reason: null,
  confirmation: "manual",
  shopStartsOnReceipt: true,
  reviewMinutes: null,
  instantMaxMinor: 30000,
  reviewHours: { opens: "08:00", closes: "17:00", timeZone: "Asia/Manila" },
};

export function acceptFirstExpress(overrides: Partial<ExpressOrder> = {}): ExpressOrder {
  return {
    status: "sending",
    originalSupplierId: "shop_a",
    currentSupplierId: "shop_a",
    declineCount: 0,
    acceptBy: at(42),
    events: [],
    refundRequired: false,
    paymentTiming: "after_acceptance",
    payBy: null,
    printSettings: [],
    acceptFlow: 2,
    acceptWindowSeconds: 60,
    request: { requestId: "order_1", attempt: 1, previousOrderId: null, nextOrderId: null, shopInRound: 1, shopsPerRound: 3 },
    reroute: null,
    money: MONEY,
    payment: { method: null, release: null, review: null, status: "not_submitted", options: null },
    pickupPoint: null,
    ...overrides,
  };
}

export function acceptFirstOrder(overrides: Partial<Order> = {}, express: Partial<ExpressOrder> = {}): Order {
  return {
    id: "order_1",
    clientId: "client_1",
    supplierId: "shop_a",
    riderId: null,
    state: "supplier_assigned",
    fulfillmentMode: "pickup",
    totalMinor: 4350,
    deliveryFeeMinor: null,
    orderType: "express",
    payments: {},
    expressOrder: acceptFirstExpress(express),
    ...overrides,
  } as unknown as Order;
}

/** The shop accepted: five minutes to pay, with the API's choices. */
export function acceptedOrder(methods: ExpressPayOption[], express: Partial<ExpressOrder> = {}, overrides: Partial<Order> = {}): Order {
  return acceptFirstOrder(
    { state: "awaiting_initial_payment", ...overrides },
    {
      status: "accepted",
      acceptBy: null,
      payBy: at(292),
      payment: {
        method: null,
        release: null,
        review: null,
        status: "not_submitted",
        options: {
          amountMinor: overrides.totalMinor ?? 4350,
          payBy: at(292),
          defaultMethod: methods.find((row) => row.available)?.method === "cash_at_pickup" ? "cash_at_pickup" : "qr_ph",
          methods,
        },
      },
      ...express,
    },
  );
}

/**
 * `pay/start` as an older GRIDGO answers it: no such route, so Pay works as it
 * always did (gridgo-api#570). A test about the hold serves its own answer.
 */
export function payStartAsOlderGridgo() {
  useExpressPayStart.getState().reset();
  useQrShown.setState({ shown: {}, proofs: {}, cashChosen: {} });
  const start = jest.isMockFunction(api.startExpressPayment) ? jest.mocked(api.startExpressPayment) : jest.spyOn(api, "startExpressPayment");
  start.mockReset();
  start.mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
}

/** What the client chose from at Send: the map's place, its printers and the sort. */
export function seedRequest() {
  payStartAsOlderGridgo();
  useExpressRequest.setState({
    requests: {
      order_1: { place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null }, cards: [SHOP_A, SHOP_B], sort: "nearby" },
    },
  });
  useExpressShops.getState().remember([SHOP_A, SHOP_B]);
}

/**
 * An "I'm on my way" PIN order (83C6494A) after the client chose cash: the
 * shop accepted and the tracker is GRIDGO's own (invented names and times).
 */
export function pinOrder(express: Partial<ExpressOrder> = {}, overrides: Partial<Order> & { tracker?: unknown } = {}): Order {
  return acceptFirstOrder(
    { state: "production", tracker: pinTracker(), ...overrides },
    {
      status: "printing",
      acceptBy: null,
      pickupHandover: "on_my_way_pin",
      printSettings: [
        { fileId: "file_1", pages: { range: null, total: 12, printed: 12 }, copies: 1, colour: "bw", paper: "a4", sides: "one", layout: "fit_to_paper", note: "", acceptedWarnings: [] },
      ],
      payment: { method: "cash_at_pickup", release: null, review: null, status: "pending_confirmation", options: null },
      ...express,
    },
  );
}

export function pinTracker(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    status: "printing",
    readyBy: at(600),
    steps: [
      { key: "sent", status: "done", at: at(-1200) },
      { key: "accepted", status: "done", at: at(-1140), byFirstName: "Joan" },
      { key: "printing", status: "current", at: at(-600), byFirstName: "Antonette", progress: { done: 60, total: 100, unit: "pages" } },
      { key: "ready", status: "upcoming", at: null, expectedAt: at(600), byFirstName: null },
      { key: "picked_up", status: "upcoming", at: null },
    ],
    notifiesEveryStep: true,
    pickup: { handover: "on_my_way_pin", onMyWayAvailable: false, onMyWayAt: null, walkMinutes: null },
    quickMessages: [],
    ratingDue: false,
    ...overrides,
  };
}
