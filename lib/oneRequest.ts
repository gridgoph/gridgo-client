import { newIdempotencyKey, request } from "@/lib/api";
import { oneBase, type Timing } from "@/lib/oneOrder";
import { canRequest, mapBody, type Filters, type Printer } from "@/lib/onePrinter";
import type { Deal, Job } from "@/lib/serviceOrder";
import type { PendingRequest } from "@/lib/serviceOrderApi";

export type Agreement = Omit<Deal, "status" | "payment" | "expiresAt"> & {
  status: Deal["status"] | "cancelled" | "ordered";
  mode: Timing["mode"]; date: string; rush: boolean;
  acceptStartsAt: string; acceptBy: string; expiresAt: string;
  actionBy: "client" | "supplier" | null;
  fulfillmentModes?: ("pickup" | "delivery")[];
};
export type Detail = { deal: Agreement; request: { job: Job; shop: Printer; date: string } };
const path = oneBase + "/requests";
export const requestPath = (id: string) => path + "/" + encodeURIComponent(id);
export const readRequest = (id: string) => request<Detail>(requestPath(id));
export const listRequests = () => request<{ requests: PendingRequest[] }>(path);

export function postOnce<T>(path: string, body: object) {
  const key = newIdempotencyKey();
  const payload = JSON.stringify(body);
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= request<T>(path, {
      method: "POST", body: payload, headers: { "Idempotency-Key": key },
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

export function submission(job: Job, timing: Timing, filters: Filters, shop: Printer) {
  if (!canRequest(shop, timing.mode)) throw new Error("Choose an available printer.");
  const { supplierId, selectionToken } = shop;
  const send = postOnce<{ deal: Agreement }>(path, { ...mapBody(job, timing, filters), supplierId, selectionToken });
  let pending: Promise<Detail> | undefined;
  let sent = false;
  async function run() {
    // An active request may belong to an earlier visit. Show that request,
    // never a second submission or a guessed copy of the local draft.
    const { requests } = await listRequests();
    if (requests.length) return readRequest(requests[0].id);
    const { deal } = await send();
    sent = true;
    return { deal, request: { job, shop, date: deal.date } };
  }
  return {
    run: () => pending ??= run().finally(() => { if (!sent) pending = undefined; }),
    selectionToken,
  };
}
