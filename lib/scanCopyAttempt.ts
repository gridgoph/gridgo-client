import * as api from "@/lib/api";
import { isUncertainCheckout, placedFrom } from "@/lib/checkoutReconcile";
import { liveGeneration } from "@/lib/live";
import { newUploadKey } from "@/lib/upload/send";

/**
 * A Scan and copy order GRIDGO may have placed without the phone hearing. It
 * has no basket to read back, so the request itself is kept, for this account
 * only. Sending it again with its key can never make a second order, but it can
 * make the first: the request may never have arrived. So that happens only when
 * the client asks for it by name (`components/express/UnheardScanOrder.tsx`),
 * and nothing else is sent until the client has settled this one.
 */
export type ScanCopyAttempt = { readonly owner: number; readonly key: string; readonly body: api.CreateScanCopyOrderBody };
let unheard: ScanCopyAttempt | null = null;

export const unheardScanCopyOrder = (): ScanCopyAttempt | null => (unheard?.owner === liveGeneration() ? unheard : null);

/** Whether this is the order that attempt sent, whenever the rights were agreed to. */
export function isSameScanCopyOrder({ body: { artworkRights: _then, ...sent } }: ScanCopyAttempt, body: api.CreateScanCopyOrderBody): boolean {
  const { artworkRights: _now, ...asked } = body;
  return JSON.stringify(sent) === JSON.stringify(asked);
}

/** GRIDGO read the request and said no. Anything else, a 429 or a 500 included, says nothing about the order. */
const refused = (error: unknown) =>
  error instanceof api.ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)
  && !isUncertainCheckout(error);

async function send(attempt: ScanCopyAttempt): Promise<string> {
  unheard = attempt;
  try {
    const { order } = await api.createScanCopyOrder(attempt.body, attempt.key);
    if (unheard === attempt) unheard = null;
    return order.id;
  } catch (failure) {
    if (refused(failure) && unheard === attempt) unheard = null;
    throw failure;
  }
}

/** Sends a new order. Never while an earlier one is unknown. */
export async function placeScanCopyOrder(body: api.CreateScanCopyOrderBody): Promise<string> {
  if (unheardScanCopyOrder()) throw new Error("An earlier order is not settled");
  return send({ owner: liveGeneration(), key: newUploadKey(), body });
}

/** Sends that same order again: same key, same body. */
export async function resendScanCopyOrder(attempt: ScanCopyAttempt): Promise<string> {
  if (unheardScanCopyOrder() !== attempt) throw new Error("Request cancelled");
  return send({ ...attempt });
}

/** Only reads: the order that attempt became, found by its receipt. A list without it proves nothing, so the attempt stays. */
export async function lookUpScanCopyOrder(attempt: ScanCopyAttempt): Promise<string | null> {
  const orderId = await placedFrom(() => api.listOrders(), attempt.body.payment?.proofFileId ?? null, null);
  if (orderId) discardScanCopyOrder(attempt);
  return orderId;
}

/** The client is done with that attempt. The next order gets a key of its own. */
export function discardScanCopyOrder(attempt: ScanCopyAttempt): void {
  if (unheard === attempt) unheard = null;
}
