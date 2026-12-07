/**
 * Express attempts whose outcome GRIDGO has not answered for sure (review of
 * #564): a checkout of a draft cart, or an Ask price send. Each is kept by its
 * own identity (cart id, Ask body key) until an answer about *that* attempt
 * arrives, because an answer about another cart says nothing about it. While
 * any is kept, "Order the regular way" waits (`regularSwitchBlocked`).
 *
 * "Check again" reads each kept attempt back without sending it again: a
 * checkout through its cart (the read checkout reconciliation already uses),
 * an Ask through the client's own orders, so it works when the shop's card
 * has gone from the map.
 */

import * as api from "@/lib/api";

/** A checkout sent for this cart: `open` while the request itself is still out. */
export type CheckoutAttempt = { at: number; open: boolean };

/** An Ask send: its exact body and Idempotency-Key, and when it first went out. */
export type AskAttempt = { body: { supplierId: string }; key: string; at: number };

/**
 * An Ask with no order from its shop this long after it went out was not
 * placed: far past the phone's 20 s request deadline and GRIDGO's own work.
 */
export const ASK_SETTLE_MS = 2 * 60_000;

/** Clock slack when matching an order to the attempt that made it. */
const SLACK_MS = 60_000;

type Deps = {
  getCart: (cartId: string) => Promise<api.Cart>;
  listOrders: () => Promise<api.Order[]>;
  now: () => number;
};

const defaultDeps: Deps = {
  getCart: (cartId) => api.getCart(cartId),
  listOrders: () => api.listOrders(),
  now: () => Date.now(),
};

export type AttemptsCheck = {
  /** An order one of the attempts placed: the client is taken to it. */
  placedOrderId: string | null;
  /** Checkouts answered for sure (placed, or the cart is still an unplaced draft). */
  settledCheckouts: string[];
  /** Asks answered for sure (placed, or no order from that shop long after it went out). */
  settledAsks: string[];
};

function errorCode(error: unknown): string | null {
  if (!(error instanceof api.ApiError)) return null;
  const body = error.body as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : null;
}

/** The newest Express order from this shop (or any shop) since the attempt began. */
function orderSince(orders: readonly api.Order[], at: number, supplierId: string | null): string | null {
  const found = orders
    .filter((order) => order.orderType === "express" && Date.parse(order.createdAt) >= at - SLACK_MS)
    .filter((order) => supplierId == null || order.supplierId === supplierId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return found[0]?.id ?? null;
}

/** Reads every kept attempt back once. Nothing is sent again; a failed read settles nothing. */
export async function reconcileExpressAttempts(
  state: { checkouts: Record<string, CheckoutAttempt>; askSends: Record<string, AskAttempt> },
  deps: Partial<Deps> = {},
): Promise<AttemptsCheck> {
  const { getCart, listOrders, now } = { ...defaultDeps, ...deps };
  const result: AttemptsCheck = { placedOrderId: null, settledCheckouts: [], settledAsks: [] };
  let orders: api.Order[] | null | undefined;
  const readOrders = async () => {
    if (orders === undefined) orders = await listOrders().catch(() => null);
    return orders;
  };

  for (const [cartId, attempt] of Object.entries(state.checkouts)) {
    // Still out: its own answer settles it.
    if (attempt.open) continue;
    try {
      const cart = await getCart(cartId);
      if (cart.checkedOutOrderId) {
        result.placedOrderId ??= cart.checkedOutOrderId;
        result.settledCheckouts.push(cartId);
      } else if (cart.state === "draft") {
        result.settledCheckouts.push(cartId);
      }
    } catch (error) {
      if (errorCode(error) !== "cart_not_found") continue;
      const found = orderSince((await readOrders()) ?? [], attempt.at, null);
      if (found) {
        result.placedOrderId ??= found;
        result.settledCheckouts.push(cartId);
      }
    }
  }

  const asks = Object.entries(state.askSends);
  if (asks.length) {
    const list = await readOrders();
    if (list) {
      for (const [key, attempt] of asks) {
        const found = orderSince(list, attempt.at, attempt.body.supplierId);
        if (found) {
          result.placedOrderId ??= found;
          result.settledAsks.push(key);
        } else if (now() - attempt.at > ASK_SETTLE_MS) {
          result.settledAsks.push(key);
        }
      }
    }
  }
  return result;
}
