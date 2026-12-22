import * as api from "@/lib/api";
import { placedFrom, RECONCILE_DELAYS_MS } from "@/lib/checkoutReconcile";
import { liveGeneration } from "@/lib/live";
import { newUploadKey } from "@/lib/upload/send";

/**
 * A Scan and copy order GRIDGO may have placed without the phone hearing. It
 * has no basket to read back, so the request itself is kept: GRIDGO answers the
 * same key and body with the order it already made.
 */
type Attempt = { owner: number; flow: number; key: string; body: api.CreateScanCopyOrderBody };
let unheard: Attempt | null = null;

const held = () => (unheard?.owner === liveGeneration() ? unheard : null);
const proofOf = (body: api.CreateScanCopyOrderBody) => body.payment?.proofFileId ?? null;

/** Whether an earlier try in this Express attempt has no answer yet: its receipt may already be on an order. */
export const scanCopyUnheard = (flow: number) => held()?.flow === flow;

/** What was ordered, without when and on which device the rights were agreed to. */
const asked = ({ artworkRights: _rights, ...body }: api.CreateScanCopyOrderBody) => JSON.stringify(body);

/** GRIDGO read the request and said no. Anything else, a 429 or a 500 included, says nothing about the order. */
const refused = (error: unknown) =>
  error instanceof api.ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The order the unheard try became, looked up by its receipt for as long as
 * GRIDGO may still be saving it. None by then: it is let go, and nothing was
 * placed. A look-up that fails throws and keeps it.
 */
export async function findUnheardScanCopyOrder(): Promise<string | null> {
  const attempt = held();
  if (!attempt) return null;
  for (const delay of RECONCILE_DELAYS_MS) {
    if (delay) await wait(delay);
    if (held() !== attempt) return null;
    const orderId = await placedFrom(() => api.listOrders(), proofOf(attempt.body), null);
    if (orderId) {
      if (unheard === attempt) unheard = null;
      return orderId;
    }
  }
  if (unheard === attempt) unheard = null;
  return null;
}

/**
 * Sends the order. After a lost answer the same order goes out again exactly as
 * it was. If the client changed it since, the earlier one is looked up first:
 * found, it is the answer; not found, the changed order is sent.
 */
export async function placeScanCopyOrder(body: api.CreateScanCopyOrderBody, flow: number): Promise<string> {
  const owner = liveGeneration();
  // A new Express order with a receipt of its own is not a retry of the last one:
  // opening that one instead would leave this payment with no order.
  if (unheard && (unheard.owner !== owner || (unheard.flow !== flow && proofOf(unheard.body) !== proofOf(body)))) unheard = null;
  if (unheard && asked(unheard.body) !== asked(body)) {
    const earlier = await findUnheardScanCopyOrder();
    if (earlier) return earlier;
    if (liveGeneration() !== owner) throw new Error("Request cancelled");
  }
  const again = unheard !== null;
  const attempt: Attempt = unheard ? { ...unheard, flow } : { owner, flow, key: newUploadKey(), body };
  unheard = attempt;
  try {
    const { order } = await api.createScanCopyOrder(attempt.body, attempt.key);
    if (unheard === attempt) unheard = null;
    return order.id;
  } catch (failure) {
    if (!refused(failure) || unheard !== attempt) throw failure;
    // Refused after a lost answer: the first send may still have become an order.
    const earlier = again ? await placedFrom(() => api.listOrders(), proofOf(attempt.body), null) : null;
    if (unheard === attempt) unheard = null;
    if (earlier) return earlier;
    throw failure;
  }
}
