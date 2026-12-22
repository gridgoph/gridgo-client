import * as api from "@/lib/api";
import { placedFrom } from "@/lib/checkoutReconcile";
import { liveGeneration } from "@/lib/live";
import { newUploadKey } from "@/lib/upload/send";

/**
 * A Scan and copy order GRIDGO may have placed without the phone hearing. It
 * has no basket to read back, so the request itself is kept: GRIDGO answers the
 * same key and body with the order it already made, or refuses it for good. Only
 * that settles it. A list of orders without it proves nothing.
 */
type Attempt = {
  owner: number;
  flow: number;
  key: string;
  body: api.CreateScanCopyOrderBody;
  /** The unsettled request this one changes. Both carry one receipt, and GRIDGO puts a receipt on one order only. */
  before?: Attempt;
};
let unheard: Attempt | null = null;

const held = () => (unheard?.owner === liveGeneration() ? unheard : null);
const proofOf = (body: api.CreateScanCopyOrderBody) => body.payment?.proofFileId ?? null;

/** Whether an earlier try in this Express attempt has no answer yet: its receipt may already be on an order. */
export const scanCopyUnheard = (flow: number) => held()?.flow === flow;

/** What was ordered, without when and on which device the rights were agreed to. */
const asked = ({ artworkRights: _rights, ...body }: api.CreateScanCopyOrderBody) => JSON.stringify(body);

/** GRIDGO read the request and said no. Anything else, a 429 or a 500 included, says nothing about the order. */
export const scanCopyRefused = (error: unknown) =>
  error instanceof api.ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);

async function send(attempt: Attempt, again: boolean): Promise<string> {
  unheard = attempt;
  try {
    const { order } = await api.createScanCopyOrder(attempt.body, attempt.key);
    if (unheard === attempt) unheard = null;
    return order.id;
  } catch (failure) {
    if (!scanCopyRefused(failure) || unheard !== attempt) throw failure;
    // Refused, perhaps because an earlier send already put this receipt on an order.
    const earlier = again || attempt.before ? await placedFrom(() => api.listOrders(), proofOf(attempt.body), null) : null;
    if (unheard === attempt) unheard = earlier || !attempt.before ? null : { ...attempt.before, flow: attempt.flow };
    if (earlier) return earlier;
    throw failure;
  }
}

/** Asks for the unheard order again exactly as it was. Null when there is none. A refusal throws: it was not placed. */
export async function settleScanCopyOrder(flow: number): Promise<string | null> {
  const last = held();
  return last ? send({ ...last, flow }, true) : null;
}

/**
 * Sends the order. After a lost answer the same order goes out again exactly as
 * it was. Changed since with the same receipt, it goes out as changed: GRIDGO
 * refuses the second of the two. Changed to another receipt, the earlier order
 * is settled first, and the changed one goes only once that was refused.
 * `live`: this Express attempt is still open; nothing more is sent once it is not.
 */
export async function placeScanCopyOrder(body: api.CreateScanCopyOrderBody, flow: number, live: () => boolean): Promise<string> {
  const owner = liveGeneration();
  // A new Express order with a receipt of its own is not a retry of the last one:
  // opening that one instead would leave this payment with no order.
  if (unheard && (unheard.owner !== owner || (unheard.flow !== flow && proofOf(unheard.body) !== proofOf(body)))) unheard = null;
  let last = held();
  while (last && proofOf(last.body) !== proofOf(body)) {
    try {
      return await send({ ...last, flow }, true);
    } catch (failure) {
      if (!scanCopyRefused(failure)) throw failure;
    }
    if (!live() || liveGeneration() !== owner) throw new Error("Request cancelled");
    last = held();
  }
  if (last && asked(last.body) === asked(body)) return send({ ...last, flow }, true);
  return send({ owner, flow, key: newUploadKey(), body, before: last ? (last.before ?? last) : undefined }, false);
}
