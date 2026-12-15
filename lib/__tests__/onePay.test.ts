import * as api from "@/lib/api";
import { checkoutAttempt, offeredMethods, quoteFor, quoteQueue, type Quote } from "@/lib/onePay";
import type { Agreement } from "@/lib/oneRequest";
import { noteServerDate } from "@/lib/serverClock";
import { waiting } from "@/test/serviceOrder";

const end = "2099-01-02T00:15:00Z";
const deal: Agreement = {
  ...waiting, date: "2099-01-03", status: "agreed", mode: "dated", rush: false, fileChecked: true,
  actionBy: "client", acceptStartsAt: "2099-01-02T00:00:00Z", acceptBy: end, expiresAt: end,
  fulfillmentModes: ["pickup","delivery"],
};
const quote: Quote = {
  quoteId: "q", fulfillmentMode: "pickup", expiresAt: end, deliveryAddress: null,
  pickup: { kind: "office", name: "GRIDGO Office", address: "Davao", readyAt: end, distanceMeters: 650 },
  payment: { clientItemSubtotalMinor: 29500, totalMinor: 30600, deliveryFeeMinor: 1100, dueMinor: 30600, methods: ["qr"], held: false },
};
const evidence = { artworkRights: null, replacement: false, consent: false };
const placed = { orderId: "placed", express: false };
const now = Date.now();
noteServerDate(new Date(now).toUTCString(), now, now);
afterEach(() => jest.restoreAllMocks());

it("asks only for destinations the agreement allows and never passes an address for pickup", () => {
  expect(quoteFor(deal, "delivery")).toBeNull();
  expect(quoteFor({ ...deal, fulfillmentModes: ["pickup"] }, "delivery", "address")).toBeNull();
  expect(quoteFor(deal, "pickup", "address")).toEqual({ fulfillmentMode: "pickup", expectedVersion: deal.version });
  expect(quoteFor(deal, "delivery", "address")).toMatchObject({ addressId: "address" });
});

it("serializes destination changes even if an earlier answer is lost", async () => {
  let reject!: (error: Error) => void;
  const pending = new Promise<never>((_, fail) => { reject = fail; });
  const call = jest.spyOn(api, "request").mockReturnValueOnce(pending).mockResolvedValueOnce(quote);
  const load = quoteQueue(deal.id);
  const first = load(quoteFor(deal, "delivery", "address")!);
  const second = load(quoteFor(deal, "pickup")!);
  await Promise.resolve();
  expect(call).toHaveBeenCalledTimes(1);
  reject(new Error("offline"));
  await expect(first).rejects.toThrow("offline");
  await expect(second).resolves.toBe(quote);
  expect(call).toHaveBeenCalledTimes(2);
});

it("offers only returned methods and never accepts held or expired quotes", () => {
  expect(offeredMethods(quote, deal, now)).toEqual(["qr"]);
  expect(offeredMethods(quote, deal, Date.parse(end))).toEqual([]);
  expect(offeredMethods({ ...quote, payment: { ...quote.payment, held: true } }, deal, now)).toEqual([]);
  expect(() => checkoutAttempt(deal, quote, "cash", evidence)).toThrow();
  const express = { ...deal, mode: "now" as const };
  const counter: Quote = { ...quote, pickup: { ...quote.pickup!, kind: "shop" },
    payment: { ...quote.payment, methods: ["qr","cash"], expressConfirmation: "review" } };
  expect(offeredMethods(counter, express, now)).toEqual(["qr","cash"]);
  expect(() => checkoutAttempt(express, counter, "cash", evidence)).toThrow();
  expect(() => checkoutAttempt(express, counter, "cash", { ...evidence, confirmed: "review" })).not.toThrow();
});

it("requires new consent to the full server total after losing a voucher", async () => {
  const changed: Quote = { ...quote, priceChange: { reason: "voucher_unavailable", previousPrintMinor: 29000, printMinor: 29500 } };
  expect(() => checkoutAttempt(deal, changed, "qr", evidence)).toThrow();
  const call = jest.spyOn(api, "request").mockResolvedValueOnce({ deal }).mockResolvedValueOnce(placed);
  await checkoutAttempt(deal, changed, "qr", { ...evidence, consent: true }).run();
  expect(JSON.parse(String(call.mock.calls[1][1]?.body))).toEqual({
    expectedVersion: deal.version, payment: { method: "qr" }, quoteId: quote.quoteId, acceptedTotalMinor: 30600,
  });
});

it("shares repeat taps and reads before replaying the same key and evidence after a lost answer", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValueOnce({ deal }).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ deal }).mockResolvedValueOnce(placed);
  const attempt = checkoutAttempt(deal, quote, "qr", evidence);
  const first = attempt.run();
  expect(attempt.run()).toBe(first);
  await expect(first).rejects.toThrow("offline");
  await expect(attempt.run()).resolves.toEqual(placed);
  await attempt.run();
  expect(call).toHaveBeenCalledTimes(4);
  expect(call.mock.calls[2][1]).toBeUndefined();
  expect(call.mock.calls[1][1]?.headers).toHaveProperty("Idempotency-Key");
  expect(call.mock.calls[1]).toEqual(call.mock.calls[3]);
});

it("returns a placed order after a lost checkout without another POST", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValueOnce({ deal }).mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce({ deal: { ...deal, status: "ordered", orderId: placed.orderId } });
  const attempt = checkoutAttempt(deal, quote, "qr", evidence);
  await expect(attempt.run()).rejects.toThrow();
  await expect(attempt.run()).resolves.toEqual(placed);
  expect(call).toHaveBeenCalledTimes(3);
});

it("never writes on an unreadable or changed request", async () => {
  const call = jest.spyOn(api, "request").mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ deal: { ...deal, version: deal.version + 1 } });
  const attempt = checkoutAttempt(deal, quote, "qr", evidence);
  await expect(attempt.run()).rejects.toThrow("offline");
  await expect(attempt.run()).rejects.toThrow("changed");
  expect(call.mock.calls.every(([, options]) => options === undefined)).toBe(true);
});
