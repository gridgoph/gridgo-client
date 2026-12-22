/**
 * Checkout when the answer never came back.
 *
 * Placing an order can take GRIDGO longer than the phone's 20 s request
 * deadline (`lib/requestDeadline.ts`). The phone then gives up, but GRIDGO
 * keeps going and places the order. Telling the client "Cannot reach GRIDGO"
 * or "Your order was not placed" at that moment is wrong, and it is how a
 * client ends up ordering twice. So an uncertain outcome is never shown as a
 * failure: the basket is read back, and once it carries `checkedOutOrderId`
 * the order was placed and the client is taken to it.
 *
 * The same basket can never become two orders (a second checkout answers
 * `409 cart_checked_out`), so "place it again" is always safe advice. Checkout
 * also sends an `Idempotency-Key`, kept for the basket until GRIDGO gives a
 * definite answer, so a GRIDGO that replays keys returns the order it already
 * made. One that does not yet ignores the header.
 */

import * as api from "@/lib/api";
import { isConnectionFailure } from "@/lib/connectionError";
import { newUploadKey } from "@/lib/upload/send";

export type CheckoutOutcome =
  | { placed: true; orderId: string; basketId: string | null }
  | { placed: false };

/** What the client reads when GRIDGO has not confirmed an order yet. */
export const CHECKOUT_UNCONFIRMED =
  "GRIDGO has not confirmed this order yet. Check your connection, then tap Place order again — the same order cannot be placed twice.";

/** The calm line for a placed order found after the phone stopped waiting. */
export const CHECKOUT_PLACED_LATE = "Your order was placed.";

/** How long that line stays up before the order opens: long enough to read. */
export const PLACED_NOTE_MS = 1_200;

function errorCode(error: unknown): string | null {
  if (!(error instanceof api.ApiError)) return null;
  const body = error.body as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : null;
}

/**
 * True when checkout may have gone through even though the phone did not hear
 * it: the request timed out or the line dropped, a proxy answered for GRIDGO,
 * or GRIDGO says this basket is already an order.
 */
export function isUncertainCheckout(error: unknown): boolean {
  if (error instanceof api.ApiError) {
    if (error.status === 409 && errorCode(error) === "cart_checked_out") return true;
    return error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504;
  }
  if (error instanceof Error && error.name === "TimeoutError") return true;
  return isConnectionFailure(error);
}

/** When this checkout attempt began. */
export function checkoutStartedAt(): number {
  return Date.now();
}

const keys = new Map<string, string>();

/** The idempotency key for checking out this basket: the same one until GRIDGO answers for sure. */
export function checkoutKey(cartId: string): string {
  const existing = keys.get(cartId);
  if (existing) return existing;
  const made = newUploadKey();
  keys.set(cartId, made);
  return made;
}

/**
 * GRIDGO answered for sure (placed, or refused with a reason): the next try is
 * a new request and gets a new key. Only an uncertain outcome keeps the key.
 */
export function settleCheckoutKey(cartId: string): void {
  keys.delete(cartId);
}

/** Read back after the order may have been placed: now, then a little later, for about half a minute. */
export const RECONCILE_DELAYS_MS = [0, 3_000, 5_000, 7_000, 10_000];

type Deps = {
  getCart: (cartId: string) => Promise<api.Cart>;
  listOrders: () => Promise<api.Order[]>;
  wait: (ms: number) => Promise<void>;
};

const defaultDeps: Deps = {
  getCart: (cartId) => api.getCart(cartId, { fresh: true }),
  listOrders: () => api.listOrders(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Find out whether checkout of this basket went through. Reads the basket a
 * few times, because GRIDGO may still be placing the order when the phone
 * gives up. A basket that no longer exists, or names no order, falls back to an
 * order tied to this attempt by its basket or its receipt; a recent order alone
 * proves nothing. `isCurrent` is false once the account changed. `placed: false` means "not confirmed yet", never
 * "refused": the client is told to place it again, which cannot duplicate.
 */
export async function reconcileCheckout(
  cartId: string,
  attempt: { proofFileId: string | null },
  deps: Partial<Deps> = {},
  isCurrent: () => boolean = () => true,
): Promise<CheckoutOutcome> {
  const { getCart, listOrders, wait } = { ...defaultDeps, ...deps };
  for (const delay of RECONCILE_DELAYS_MS) {
    if (delay) await wait(delay);
    if (!isCurrent()) return { placed: false };
    try {
      const cart = await getCart(cartId);
      if (!isCurrent()) return { placed: false };
      if (cart.checkedOutOrderId) {
        return { placed: true, orderId: cart.checkedOutOrderId, basketId: cart.basketId ?? null };
      }
      // Out of draft without naming its order: the order list knows.
      if (cart.state !== "draft") {
        const found = await placedFrom(listOrders, attempt.proofFileId, cart.basketId ?? null).catch(() => null);
        return found && isCurrent() ? { placed: true, orderId: found, basketId: cart.basketId ?? null } : { placed: false };
      }
    } catch (error) {
      if (errorCode(error) === "cart_not_found") {
        const found = await placedFrom(listOrders, attempt.proofFileId, null).catch(() => null);
        return found && isCurrent() ? { placed: true, orderId: found, basketId: null } : { placed: false };
      }
      // Still no line to GRIDGO: try again on the next beat.
    }
  }
  return { placed: false };
}

/** The first order carrying this attempt's receipt, or its basket. */
export async function placedFrom(listOrders: Deps["listOrders"], proofFileId: string | null, basketId: string | null): Promise<string | null> {
  if (!proofFileId && !basketId) return null;
  const mine = (await listOrders())
    .filter((order) => (basketId && order.basketId === basketId) || (proofFileId && order.payments?.initial?.proofFileId === proofFileId))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return mine[0]?.id ?? null;
}

/**
 * The same look-up for an Express group: the group itself says whether it
 * became an order. Returns the group once it is ordered, else null ("not
 * confirmed yet").
 */
export async function reconcileGroupCheckout(
  groupId: string,
  deps: { getGroup?: (id: string) => Promise<api.ExpressGroup>; wait?: (ms: number) => Promise<void> } = {},
  isCurrent: () => boolean = () => true,
): Promise<api.ExpressGroup | null> {
  const getGroup = deps.getGroup ?? ((id: string) => api.getExpressGroup(id));
  const wait = deps.wait ?? defaultDeps.wait;
  for (const delay of RECONCILE_DELAYS_MS) {
    if (delay) await wait(delay);
    if (!isCurrent()) return null;
    const group = await getGroup(groupId).catch(() => null);
    if (group && group.state !== "open" && group.state !== "checkout_open" && group.state !== "cancelled") return group;
  }
  return null;
}
