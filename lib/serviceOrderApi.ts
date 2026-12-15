/** Client contract in docs/SERVICE_ORDER.md. All transport goes through the authenticated client. */
import { LEGAL_CONSENT_VERSION, request, type ApprovalBody, type ArtworkRightsBody, type BigOrderTrigger } from "@/lib/api";
import {
  orderedQuantity,
  positive,
  type Deal,
  type Job,
  type PrintService,
  type Proposal,
  type Shop,
} from "@/lib/serviceOrder";
import type { DefaultPlaceSpot } from "@/lib/expressPlace";

const base = "/me/order-flow";

// Older category reads only carry the ID and summary.
export type PendingRequest = {
  oneOrderFlow?: boolean;
  id: string;
  summary: string;
  categoryCode?: string;
  version?: number;
  status?: "waiting" | "discussing" | "agreed";
  actionBy?: "client" | "supplier" | "admin";
  expiresAt?: string;
};

export async function openRequests() {
  const { requests } = await request<{ requests: PendingRequest[] }>(base + "/requests");
  return requests.filter((row) => row.id && row.categoryCode && /^[a-z0-9_]+$/.test(row.categoryCode));
}

export type SavedRequest = { job: Job; selection: { shop: Shop; proposal: Proposal } | null };

export async function services(category: string) {
  const data = await request<{ services: PrintService[]; requests?: PendingRequest[] }>(
    base + "/services?categoryCode=" + encodeURIComponent(category),
  );
  if (!Array.isArray(data.services)) throw new Error("Services unavailable");
  return data;
}

export type Limit = { quantity: number; unit: string };
export async function limits() {
  const data = await request<{ limits: { serviceId: string; bigOrderLimit: Limit }[] }>("/me/big-order-limits");
  return data.limits;
}

export async function checkLimit(job: Job): Promise<BigOrderTrigger | null> {
  const quantity = orderedQuantity(job);
  if (!quantity) throw new Error("Check the quantity and file.");
  const { serviceId } = job.service;
  const result = await request<{ isBigOrder: boolean; triggers: BigOrderTrigger[] }>("/me/big-order-limits/check", {
    method: "POST",
    body: JSON.stringify({ serviceId, quantity }),
  });
  if (result.isBigOrder === false && result.triggers?.length === 0) return null;
  const hit = result.triggers?.find((row) => row.serviceId === serviceId);
  if (
    result.isBigOrder === true &&
    hit &&
    hit.orderedQuantity === quantity &&
    positive(hit.limitQuantity) &&
    quantity >= hit.limitQuantity
  )
    return hit;
  throw new Error("Check this product’s limit again.");
}

export function jobBody(job: Job) {
  return {
    serviceId: job.service.serviceId,
    fileIds: job.files.map((f) => f.file.fileId),
    artworkLinks: job.links,
    specs: job.specs,
    quantity: job.quantity,
  };
}

export function quotes(job: Job, place: DefaultPlaceSpot | null, signal: AbortSignal) {
  return request<{ shops: Shop[]; previewPending?: boolean }>(base + "/shops", {
    method: "POST",
    signal,
    body: JSON.stringify({ ...jobBody(job), origin: place && { lat: place.lat, lng: place.lng } }),
  });
}

export type Submission =
  { target: "admin"; need: string; date: string } | ({ target: "shop"; supplierId: string } & Proposal);

export type Reply =
  | { action: "message"; text: string }
  | { action: "accept"; offerId: string }
  | { action: "counter"; offerId: string; totalMinor: number; date: string };

function dealPath(id: string) {
  return base + "/requests/" + encodeURIComponent(id);
}

export function readDeal(id: string, resume = false) {
  return request<{ deal: Deal; request?: SavedRequest }>(dealPath(id) + (resume ? "?include=request" : ""));
}

function write<T>(path: string, body: object, key: string) {
  return request<T>(path, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(body),
  });
}

export function submit(job: Job, target: Submission, previous: Deal | null, key: string) {
  const revision = previous ? { replaces: previous.id, expectedVersion: previous.version } : {};
  return write<{ deal: Deal }>(base + "/requests", { ...jobBody(job), ...target, ...revision }, key);
}

export function reply(deal: Deal, action: Reply, key: string) {
  return write<{ deal: Deal }>(dealPath(deal.id) + "/reply", { ...action, expectedVersion: deal.version }, key);
}

type CheckoutEvidence = {
  confirmation?: string;
  acknowledgeReplacement?: boolean;
  artworkRights?: ArtworkRightsBody | null;
  approval?: ApprovalBody;
};

export function checkout(deal: Deal, method: "qr" | "cash", key: string, evidence: CheckoutEvidence = {}) {
  const { confirmation, acknowledgeReplacement, artworkRights, approval } = evidence;
  return write<{ orderId: string; express: boolean }>(
    dealPath(deal.id) + "/checkout",
    {
      expectedVersion: deal.version,
      payment: { method },
      ...(confirmation ? { looksRight: true, expressConfirmation: confirmation } : {}),
      ...(confirmation && method === "cash" && acknowledgeReplacement ? { fileReplacementAcknowledged: true } : {}),
      ...(artworkRights ? { legalConsentVersion: LEGAL_CONSENT_VERSION, artworkRights } : {}),
      ...(approval ? { approval } : {}),
    },
    key,
  );
}
