import { newIdempotencyKey } from "@/lib/api";
import { flowRequest } from "@/lib/oneFlowRequest";
import { oneBase, type Timing } from "@/lib/oneOrder";
import { canRequest, mapBody, type Filters, type Printer } from "@/lib/onePrinter";
import { pinPesos } from "@/lib/printerMap";
import { dateWords, type Deal, type Job } from "@/lib/serviceOrder";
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
export const readRequest = (id: string) => flowRequest<Detail>(requestPath(id));
export const listRequests = () => flowRequest<{ requests: PendingRequest[] }>(path);

export function postOnce<T>(path: string, body: object) {
  const key = newIdempotencyKey();
  const payload = JSON.stringify(body);
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= flowRequest<T>(path, {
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

export type Answer =
  | { action: "cancel" }
  | { action: "message"; text: string }
  | { action: "accept"; offerId: string }
  | { action: "counter"; offerId: string; date: string; totalMinor: number };

export function active(deal: Agreement) {
  return ["waiting", "discussing", "agreed"].includes(deal.status) && !deal.orderId;
}

export function messageLine(event: Extract<Deal["events"][number], { kind: "message" }>) {
  if (!event.mine || !event.counterMinor) return event.text;
  return ["Your counter", pinPesos(event.counterMinor), event.date && dateWords(event.date)].filter(Boolean).join(" · ");
}

export function openPrice(deal: Agreement) {
  if (deal.priceMode !== "negotiable" || deal.status !== "discussing" || deal.actionBy !== "client") return null;
  const event = deal.events.find(e => e.kind === "price" && e.status === "open");
  return event?.kind === "price" ? event : null;
}

export function remaining(deal: Agreement, now: number) {
  const starts = Date.parse(deal.acceptStartsAt);
  const end = Date.parse(deal.status === "agreed" ? deal.expiresAt : deal.acceptBy);
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  return {
    queued: deal.mode === "dated" && deal.status !== "agreed" && now < starts,
    elapsed: now >= end,
    fraction: Math.max(0, Math.min(1, (end - now) / Math.max(1, end - starts))),
    label: Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"),
  };
}

export function answerAttempt(detail: Detail, answer: Answer) {
  const { deal } = detail;
  const body = { expectedVersion: deal.version, ...answer };
  const write = postOnce<{ deal: Agreement }>(requestPath(deal.id) + "/reply", body);
  let attempted = false;
  return {
    signature: JSON.stringify([deal.id, body]),
    async run() {
      if (attempted) {
        const latest = await readRequest(deal.id);
        if (latest.deal.version !== deal.version || latest.deal.status !== deal.status) return latest;
      }
      attempted = true;
      const result = await write();
      return { ...detail, deal: result.deal };
    },
  };
}
