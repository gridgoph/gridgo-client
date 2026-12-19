import { availableOptions, minimumQuantity } from "@/lib/serviceOptions";
import type { AcceptedFormat, ApprovalMethod, ArtworkLink, ExpressFeeRule, ExpressShop, PlatformSettings, StoredFile, User } from "@/lib/api";
import { cashCheckoutChoice } from "@/lib/cash";
import { filePageCount, type ExpressProduct } from "@/lib/express";
import { GRIDGO_OFFICE_LABEL } from "@/lib/gridgoOffice";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { canonicalCategoryCode } from "@/lib/productCategories";
import { isOpenPrinter } from "@/lib/printerMap";

export function orderFlowOn(settings?: Pick<PlatformSettings, "newOrderFlow"> | null) {
  return settings?.newOrderFlow?.enabled === true;
}

export type Control = {
  optional?: boolean;
  key: string;
  label: string;
  options: { id: string; label: string; detail?: string; minimumOrderPieces?: number }[];
};

export type PrintService = {
  measureUnit?: "mm" | "cm" | "m" | "in" | "ft" | null;
  serviceId: string;
  name: string;
  symbol: string;
  description: string;
  status: "open" | "soon";
  express: ExpressProduct | null;
  readyLine: string;
  // Anonymous minima by unit. Never accept a supplier price here.
  rates: {
    clientBasePriceMinor: number;
    unit: string;
    perPageMinor?: number;
    gridgoFeeRule?: Omit<ExpressFeeRule, "applied">;
  }[];
  formats: AcceptedFormat[];
  controls: Control[];
  quantityStep: number;
  quantityUnit: string;
  perPage: boolean;
};

export function serviceRate(category: string, service: PrintService) {
  if (canonicalCategoryCode(category) === "recognition_awards_signage" || service.status !== "open") return null;
  if (
    !positive(service.quantityStep) ||
    !service.formats?.some((f) => f.active && f.inputKind === "file") ||
    !service.controls?.every((c) => c.options?.length && availableOptions(c).length)
  )
    return null;
  return (
    service.rates
      ?.filter((r) => positive(r.clientBasePriceMinor) && r.unit?.trim())
      .sort((a, b) => a.clientBasePriceMinor - b.clientBasePriceMinor)[0] ?? null
  );
}

export type Artwork = { file: StoredFile; formatCode: string };
export type Job = {
  measurement?: { width: number; height: number };
  sizeOverrideFileIds?: string[];
  sizeCounts?: Record<string, number>;
  specialInstructions?: string;
  service: PrintService;
  files: Artwork[];
  links: ArtworkLink[];
  specs: Record<string, string>;
  quantity: number;
};

export function startJob(service: PrintService): Job {
  const specs = Object.fromEntries(service.controls.map((c) => [c.key, availableOptions(c)[0].id]));
  return {
    service,
    files: [],
    links: [],
    quantity: minimumQuantity({ service, specs }),
    specs,
  };
}

export function positive(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

export function jobSummary(job: Job) {
  return job.service.controls.map((c) => c.options.find((o) => o.id === job.specs[c.key])?.label).filter(Boolean).join(" · ");
}

/** Quantity on this preview is pieces (including whole packs), or copies for page jobs. */
export function orderedQuantity(job: Job) {
  if (job.service.controls.some((g) => g.key === "box" && !availableOptions(g).some((o) => o.id === job.specs.box))) return null;
  if (!job.files.length || job.quantity < minimumQuantity(job) || !positive(job.quantity) || job.quantity % job.service.quantityStep !== 0) return null;
  if (!job.service.perPage && !job.service.express) return job.quantity;
  let pages = 0;
  for (const { file } of job.files) {
    const count = filePageCount(file);
    if (!count) return null;
    pages += count;
  }
  const total = pages * job.quantity;
  return positive(total) ? total : null;
}

export type Shop = ExpressShop & {
  serviceId: string;
  acceptedCodes: string[];
  minimumOrderPieces: number;
  readyAt: string;
  price: NonNullable<ExpressShop["price"]>;
  pickup: "office" | "shop" | null;
  deliveryAvailable: boolean;
};

export function matchingShops(job: Job, shops: Shop[]) {
  const quantity = orderedQuantity(job);
  if (!quantity) return [];
  const formats = [...job.files, ...job.links].map((f) => f.formatCode);
  return shops
    .filter(
      (s) =>
        s.serviceId === job.service.serviceId &&
        s.supplierId &&
        s.name &&
        Number.isFinite(s.distanceMeters) &&
        s.distanceMeters >= 0 &&
        Number.isFinite(Date.parse(s.readyAt)) &&
        positive(s.price?.totalMinor) &&
        positive(s.minimumOrderPieces) &&
        quantity >= s.minimumOrderPieces &&
        formats.every((code) => s.acceptedCodes?.includes(code)) &&
        (s.pickup === "office" || s.pickup === "shop" || s.deliveryAvailable === true),
    )
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export type Proposal = { date: string; addressId: string | null };
export function shopAvailable(shop: Shop) {
  return shop.selectable === true && isOpenPrinter(shop);
}

export function canSend(shop: Shop, proposal: Proposal) {
  return shopAvailable(shop) && validDate(proposal.date) && proposal.date >= dateInput(shop.readyAt) &&
    (proposal.addressId ? shop.deliveryAvailable : !!shop.pickup);
}

export function pickupLabel(pickup: Shop["pickup"]) {
  return pickup === "shop" ? "Pick up at shop" : "Pick up at " + GRIDGO_OFFICE_LABEL;
}

export function dateInput(iso: string) {
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10);
}

export function validDate(value: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    dateInput(value) === value &&
    value >= dateInput(serverNow().toISOString())
  );
}

export function dateWords(iso: string, time = false) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const timeZone = "Asia/Manila";
  const day = date.toLocaleDateString("en-GB", { timeZone, weekday: "short", month: "short", day: "numeric" });
  return time ? day + ", " + date.toLocaleTimeString("en-PH", { timeZone, hour: "numeric", minute: "2-digit" }) : day;
}

export type PaymentQuote = {
  items: { label: string; amountMinor: number }[];
  clientItemSubtotalMinor: number;
  totalMinor: number;
  dueMinor: number;
  methods: ("qr" | "cash")[];
  held: boolean;
  expressConfirmation?: string;
  deliveryAddress: string | null;
  pickup: Shop["pickup"];
};

type Offer = {
  id: string;
  kind: "price" | "schedule";
  totalMinor: number;
  readyAt: string;
  note?: string;
  deliveryAddress?: string | null;
  pickup?: Shop["pickup"];
  status: "open" | "accepted" | "superseded";
};

export function offerDestination(offer: Offer) {
  if (offer.deliveryAddress?.trim() && !offer.pickup) return "Deliver to " + offer.deliveryAddress;
  if (!offer.deliveryAddress && (offer.pickup === "shop" || offer.pickup === "office")) return pickupLabel(offer.pickup);
  return null;
}

export type Deal = {
  id: string;
  orderId?: string;
  version: number;
  supplierId: string | null;
  status: "waiting" | "discussing" | "agreed" | "expired" | "declined";
  priceMode: "fixed" | "negotiable";
  fileChecked: boolean;
  agreedMinor: number | null;
  readyAt: string | null;
  expiresAt?: string;
  events: (Offer | { id: string; kind: "message"; mine: boolean; text: string; sentAt: string; counterMinor?: number; date?: string })[];
  payment?: PaymentQuote;
};

// Server status can change without a new version. Without a server clock,
// keep the server's answer and let the next read or write settle the deadline.
export function dealExpired(deal: Deal, now = serverNow().getTime()) {
  return deal.status === "expired" ||
    (!!deal.expiresAt && serverClockKnown() && Date.parse(deal.expiresAt) <= now);
}

export function canDiscussPrice(deal: Deal, job: Job) {
  return deal.priceMode === "negotiable" && (!job.service.express || deal.supplierId === null);
}

export function canReply(deal: Deal, job: Job, action: "message" | "accept" | "counter", offerId?: string) {
  if (dealExpired(deal) || !canDiscussPrice(deal, job)) return false;
  if (action === "message") return editable(deal) || deal.status === "agreed";
  return (
    editable(deal) &&
    deal.events.some(
      (event) => event.kind !== "message" && event.status === "open" && event.id === offerId &&
        (action !== "accept" || deal.supplierId !== null || !!offerDestination(event)),
    )
  );
}

export function activeDeal(deal: Deal | null) {
  return !!deal && (editable(deal) || deal.status === "agreed");
}

export function editable(deal: Deal) {
  return deal.status === "waiting" || deal.status === "discussing";
}

/** An offer, an accepted card or a client tap alone cannot authorize checkout. */
export function agreedPayment(deal: Deal) {
  const p = deal.payment;
  if (
    deal.orderId ||
    dealExpired(deal) ||
    deal.status !== "agreed" ||
    !deal.fileChecked ||
    !deal.readyAt ||
    !Number.isFinite(Date.parse(deal.readyAt)) ||
    !p ||
    !positive(p.totalMinor) ||
    p.totalMinor !== deal.agreedMinor ||
    !positive(p.dueMinor) ||
    p.dueMinor > p.totalMinor ||
    !p.items?.length ||
    !p.items.every((i) => Number.isSafeInteger(i.amountMinor)) ||
    p.items.reduce((sum, i) => sum + i.amountMinor, 0) !== p.totalMinor ||
    !Array.isArray(p.methods) ||
    (!p.deliveryAddress && p.pickup !== "office" && p.pickup !== "shop")
  )
    return null;
  return p;
}

export function agreementScope(deal: Deal) {
  return "order-flow:" + deal.id + ":" + deal.version;
}

// These are Add products table listings. An Admin price offer does not
// turn the underlying listing into a quote-only product.
export function agreementApproval(settings: PlatformSettings, category: string): ApprovalMethod | null {
  if (settings.approvalProofRequired !== true) return null;
  return canonicalCategoryCode(category) === "corporate_event_merch" ? "drawn" : "one_tap";
}

export function paymentMethods(p: PaymentQuote, settings: PlatformSettings, user: User | null, express = false) {
  if (p.held === true) return [];
  const cash =
    p.methods.includes("cash") &&
    (express
      ? p.pickup === "shop" && !p.deliveryAddress && !!p.expressConfirmation?.trim()
      : cashCheckoutChoice(settings, user, {
          fulfillmentMode: p.deliveryAddress ? "delivery" : "pickup",
          clientQuote: p,
        }).eligible);
  return (["qr", "cash"] as const).filter((method) => (method === "cash" ? cash : p.methods.includes("qr")));
}
