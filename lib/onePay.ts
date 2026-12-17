import { LEGAL_CONSENT_VERSION, type ApprovalBody, type ArtworkRightsBody } from "@/lib/api";
import { flowRequest } from "@/lib/oneFlowRequest";
import { postOnce, readRequest, requestPath, type Agreement } from "@/lib/oneRequest";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { positive } from "@/lib/serviceOrder";

export type Destination = "delivery" | "pickup";
export type Method = "cash" | "qr";
export type Quote = {
  quoteId: string;
  expiresAt: string;
  fulfillmentMode: Destination;
  pickup: { kind: "shop" | "office"; name: string; address: string; distanceMeters: number; readyAt: string } | null;
  deliveryAddress: string | null;
  payment: {
    clientItemSubtotalMinor: number; deliveryFeeMinor: number; totalMinor: number; dueMinor: number;
    items?: { label: string; amountMinor: number }[];
    methods: Method[]; held: boolean; expressConfirmation?: string; qrOpensAt?: string;
  };
  priceChange?: { reason: "voucher_unavailable"; previousPrintMinor: number; printMinor: number };
};

export function quoteFor(deal: Agreement, fulfillmentMode: Destination, addressId?: string) {
  if (deal.status !== "agreed" || deal.orderId || !deal.fulfillmentModes?.includes(fulfillmentMode) ||
    (fulfillmentMode === "delivery" && !addressId)) return null;
  return {
    expectedVersion: deal.version, fulfillmentMode,
    ...(fulfillmentMode === "delivery" ? { addressId } : {}),
  };
}

// GRIDGO binds the latest quote. Sequence destination changes so a slow
// previous request cannot replace the quote for the visible address.
export function quoteQueue(id: string) {
  let pending = Promise.resolve();
  return (body: NonNullable<ReturnType<typeof quoteFor>>) => {
    const result = pending.then(() => flowRequest<Quote>(requestPath(id) + "/quote", {
      method: "POST", body: JSON.stringify(body),
    }));
    pending = result.then(() => undefined, () => undefined);
    return result;
  };
}

export function offeredMethods(quote: Quote, deal: Agreement, now: number) {
  const p = quote.payment;
  if (deal.status !== "agreed" || !deal.fileChecked || deal.orderId || !deal.fulfillmentModes?.includes(quote.fulfillmentMode) ||
      !quote.quoteId || !Number.isFinite(Date.parse(quote.expiresAt)) || !Number.isFinite(Date.parse(deal.expiresAt)) ||
      (serverClockKnown() && Math.min(Date.parse(quote.expiresAt), Date.parse(deal.expiresAt)) <= now) ||
      !p || p.held !== false || !positive(p.totalMinor) || !Array.isArray(p.methods) ||
      (deal.mode === "now" && !p.expressConfirmation?.trim()) ||
      (quote.fulfillmentMode === "pickup" ? !quote.pickup?.name : !quote.deliveryAddress)) return [];
  return (["qr","cash"] as const).filter(m => p.methods.includes(m) &&
    (m !== "qr" || (positive(p.dueMinor) && p.dueMinor <= p.totalMinor)));
}

export type Evidence = {
  artworkRights: ArtworkRightsBody | null;
  approval?: ApprovalBody;
  confirmed?: string;
  replacement: boolean;
  consent: boolean;
};
export type Placed = { orderId: string; express: boolean };

export function checkoutAttempt(deal: Agreement, quote: Quote, method: Method, evidence: Evidence) {
  if (!offeredMethods(quote, deal, serverNow().getTime()).includes(method) ||
    (quote.priceChange && !evidence.consent) ||
    (deal.mode === "now" && evidence.confirmed !== quote.payment.expressConfirmation))
    throw new Error("Review this quote first.");
  const body = {
    expectedVersion: deal.version, quoteId: quote.quoteId, payment: { method },
    ...(quote.priceChange ? { acceptedTotalMinor: quote.payment.totalMinor } : {}),
    ...(deal.mode === "now" ? { looksRight: true, expressConfirmation: evidence.confirmed } : {}),
    ...(evidence.replacement ? { fileReplacementAcknowledged: true } : {}),
    ...(evidence.artworkRights ? { legalConsentVersion: LEGAL_CONSENT_VERSION, artworkRights: evidence.artworkRights } : {}),
    approval: evidence.approval,
  };
  const write = postOnce<Placed>(requestPath(deal.id) + "/checkout", body);
  let inFlight: Promise<Placed> | undefined;
  async function run(onSubmit?: (method: Method) => void): Promise<Placed> {
    const current = (await readRequest(deal.id)).deal;
    if (current.orderId) return { orderId: current.orderId, express: current.mode === "now" };
    if (current.version !== deal.version || !offeredMethods(quote, current, serverNow().getTime()).includes(method))
      throw new Error("This agreement changed. Review it again.");
    // A retry may find an existing order on the read above. Only a real
    // checkout write can change which payment step to open after recovery.
    onSubmit?.(method);
    const result = await write();
    if (!result.orderId || typeof result.express !== "boolean") throw new Error("Couldn’t confirm the order.");
    return result;
  }
  return {
    version: deal.version, quoteId: quote.quoteId, method,
    run: (onSubmit?: (method: Method) => void) => inFlight ??= run(onSubmit).catch(error => { inFlight = undefined; throw error; }),
  };
}
