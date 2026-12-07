import { ASK_SETTLE_MS, reconcileExpressAttempts } from "@/lib/expressAttempts";
import { REGULAR_WAIT_ASK, REGULAR_WAIT_UNCERTAIN, regularSwitchBlocked } from "@/lib/howSoon";

const NOW = Date.parse("2026-12-07T06:00:00Z");
const order = (over: Record<string, unknown>) => ({ id: "o", orderType: "express", supplierId: "shop_1", createdAt: new Date(NOW - 30_000).toISOString(), ...over }) as never;

describe("regularSwitchBlocked", () => {
  const base = { asking: null, askSends: {}, checkouts: {} };
  it("is free with nothing pending", () => expect(regularSwitchBlocked(base)).toBeNull());
  it("waits on an Ask in flight, and points to Orders for any attempt whose outcome is unknown", () => {
    expect(regularSwitchBlocked({ ...base, asking: "shop_1" })).toBe(REGULAR_WAIT_ASK);
    expect(regularSwitchBlocked({ ...base, checkouts: { a: { at: NOW, open: false } } })).toBe(REGULAR_WAIT_UNCERTAIN);
    expect(regularSwitchBlocked({ ...base, askSends: { k: { body: { supplierId: "s" }, key: "i", at: NOW } } })).toBe(REGULAR_WAIT_UNCERTAIN);
  });
  it("says a checkout still out is being sent", () => {
    expect(regularSwitchBlocked({ ...base, checkouts: { a: { at: NOW, open: true } } })).toBe(REGULAR_WAIT_ASK);
  });
});

describe("reconcileExpressAttempts", () => {
  it("opens an order a checkout placed", async () => {
    const result = await reconcileExpressAttempts(
      { checkouts: { cart_a: { at: NOW - 60_000, open: false } }, askSends: {} },
      { getCart: async () => ({ id: "cart_a", state: "checked_out", checkedOutOrderId: "ord_a" }) as never, listOrders: async () => [], now: () => NOW },
    );
    expect(result).toEqual({ placedOrderId: "ord_a", settledCheckouts: ["cart_a"], settledAsks: [] });
  });

  it("settles a checkout whose cart is still a draft, and only that one", async () => {
    const result = await reconcileExpressAttempts(
      { checkouts: { cart_a: { at: NOW - 60_000, open: false }, cart_b: { at: NOW - 60_000, open: false } }, askSends: {} },
      {
        getCart: async (id) => ({ id, state: id === "cart_a" ? "draft" : "draft_pending" }) as never,
        listOrders: async () => [],
        now: () => NOW,
      },
    );
    expect(result.settledCheckouts).toEqual(["cart_a"]);
    expect(result.placedOrderId).toBeNull();
  });

  it("finds an Ask's order from that shop even when its card has gone", async () => {
    const result = await reconcileExpressAttempts(
      { checkouts: {}, askSends: { k: { body: { supplierId: "shop_1" }, key: "i", at: NOW - 60_000 } } },
      { getCart: jest.fn(), listOrders: async () => [order({ id: "ord_ask" })], now: () => NOW },
    );
    expect(result).toEqual({ placedOrderId: "ord_ask", settledCheckouts: [], settledAsks: ["k"] });
  });

  it("settles an old Ask with no order, keeps a young one, and never re-sends either", async () => {
    const result = await reconcileExpressAttempts(
      {
        checkouts: {},
        askSends: {
          old: { body: { supplierId: "shop_1" }, key: "i1", at: NOW - ASK_SETTLE_MS - 1 },
          young: { body: { supplierId: "shop_2" }, key: "i2", at: NOW - 1_000 },
        },
      },
      { getCart: jest.fn(), listOrders: async () => [order({ supplierId: "shop_9" })], now: () => NOW },
    );
    expect(result).toEqual({ placedOrderId: null, settledCheckouts: [], settledAsks: ["old"] });
  });

  it("settles nothing when the orders cannot be read", async () => {
    const result = await reconcileExpressAttempts(
      { checkouts: { cart_a: { at: NOW, open: false } }, askSends: { k: { body: { supplierId: "s" }, key: "i", at: 0 } } },
      { getCart: async () => { throw new Error("offline"); }, listOrders: async () => { throw new Error("offline"); }, now: () => NOW },
    );
    expect(result).toEqual({ placedOrderId: null, settledCheckouts: [], settledAsks: [] });
  });

  it("does not check a checkout still out", async () => {
    const getCart = jest.fn();
    await reconcileExpressAttempts({ checkouts: { cart_a: { at: NOW, open: true } }, askSends: {} }, { getCart, listOrders: async () => [], now: () => NOW });
    expect(getCart).not.toHaveBeenCalled();
  });
});
