import { ApiError, type Cart, type Order } from "@/lib/api";
import {
  checkoutKey,
  isUncertainCheckout,
  RECONCILE_DELAYS_MS,
  reconcileCheckout,
  settleCheckoutKey,
} from "@/lib/checkoutReconcile";
import { ConnectionError } from "@/lib/connectionError";

function cart(over: Partial<Cart> = {}): Cart {
  return { id: "cart_1", state: "draft", checkedOutOrderId: null, lines: [], createdAt: "", updatedAt: "", ...over } as Cart;
}

const noWait = () => Promise.resolve();

describe("isUncertainCheckout", () => {
  it("treats a deadline, a dropped line, a proxy answer and an already-placed basket as uncertain", () => {
    const timeout = new Error("Cannot reach GRIDGO right now. Check your internet connection and try again.");
    timeout.name = "TimeoutError";
    expect(isUncertainCheckout(timeout)).toBe(true);
    expect(isUncertainCheckout(new ConnectionError("fetch failed"))).toBe(true);
    expect(isUncertainCheckout(new ApiError(502, null))).toBe(true);
    expect(isUncertainCheckout(new ApiError(504, null))).toBe(true);
    expect(isUncertainCheckout(new ApiError(409, { error: "cart_checked_out" }))).toBe(true);
  });

  it("leaves GRIDGO's definite refusals alone", () => {
    expect(isUncertainCheckout(new ApiError(409, { error: "member_perk_changed" }))).toBe(false);
    expect(isUncertainCheckout(new ApiError(400, { error: "payment_reference_invalid" }))).toBe(false);
    expect(isUncertainCheckout(new ApiError(500, { error: "internal" }))).toBe(false);
  });
});

describe("checkoutKey", () => {
  it("keeps one key per basket until GRIDGO answers for sure", () => {
    const first = checkoutKey("cart_key");
    expect(checkoutKey("cart_key")).toBe(first);
    expect(checkoutKey("cart_other")).not.toBe(first);
    settleCheckoutKey("cart_key");
    expect(checkoutKey("cart_key")).not.toBe(first);
  });
});

describe("reconcileCheckout", () => {
  it("opens the order the basket became at once when GRIDGO already placed it", async () => {
    const getCart = jest.fn().mockResolvedValue(cart({ state: "checked_out", checkedOutOrderId: "ord_9", basketId: "bsk_1" }));
    await expect(reconcileCheckout("cart_1", { proofFileId: null }, { getCart, wait: noWait })).resolves.toEqual({
      placed: true,
      orderId: "ord_9",
      basketId: "bsk_1",
    });
    expect(getCart).toHaveBeenCalledTimes(1);
  });

  it("keeps looking while GRIDGO is still placing it", async () => {
    const getCart = jest
      .fn()
      .mockRejectedValueOnce(new ConnectionError("fetch failed"))
      .mockResolvedValueOnce(cart())
      .mockResolvedValue(cart({ state: "checked_out", checkedOutOrderId: "ord_late" }));
    const wait = jest.fn(noWait);
    await expect(reconcileCheckout("cart_1", { proofFileId: null }, { getCart, wait })).resolves.toEqual({
      placed: true,
      orderId: "ord_late",
      basketId: null,
    });
    expect(getCart).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenNthCalledWith(1, RECONCILE_DELAYS_MS[1]);
  });

  it("says not confirmed, never refused, when the basket is still a draft", async () => {
    const getCart = jest.fn().mockResolvedValue(cart());
    const listOrders = jest.fn();
    await expect(reconcileCheckout("cart_1", { proofFileId: null }, { getCart, listOrders, wait: noWait })).resolves.toEqual({
      placed: false,
    });
    expect(getCart).toHaveBeenCalledTimes(RECONCILE_DELAYS_MS.length);
    // A draft basket is not an order: no guessing from the order list.
    expect(listOrders).not.toHaveBeenCalled();
  });

  const orders = [
    { id: "ord_other", createdAt: "2026-12-01T08:00:12Z", payments: { initial: { proofFileId: "file_else" } } },
    { id: "ord_mine", createdAt: "2026-12-01T08:00:05Z", basketId: "bsk_1", payments: { initial: { proofFileId: "file_mine" } } },
  ] as unknown as Order[];

  it("takes only an order tied to this attempt when the basket is gone", async () => {
    const getCart = jest.fn().mockRejectedValue(new ApiError(404, { error: "cart_not_found" }));
    const listOrders = jest.fn().mockResolvedValue(orders);
    const look = (proofFileId: string | null) => reconcileCheckout("cart_1", { proofFileId }, { getCart, listOrders, wait: noWait });
    await expect(look("file_mine")).resolves.toMatchObject({ placed: true, orderId: "ord_mine" });
    // Cash, or another receipt: a recent order proves nothing.
    await expect(look(null)).resolves.toEqual({ placed: false });
    await expect(look("file_new")).resolves.toEqual({ placed: false });
  });

  it("knows a basket's order by the basket it became", async () => {
    const getCart = jest.fn().mockResolvedValue(cart({ state: "checked_out", basketId: "bsk_1" }));
    const listOrders = jest.fn().mockResolvedValue(orders);
    await expect(reconcileCheckout("cart_1", { proofFileId: null }, { getCart, listOrders, wait: noWait })).resolves.toMatchObject({ placed: true, orderId: "ord_mine" });
  });

  it("stops when the screen has gone", async () => {
    const getCart = jest.fn();
    await expect(reconcileCheckout("cart_1", { proofFileId: null }, { getCart, wait: noWait }, () => false)).resolves.toEqual({
      placed: false,
    });
    expect(getCart).not.toHaveBeenCalled();
  });
});
