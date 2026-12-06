import type { ExpressOrder, ExpressPriceDiscussion, ExpressPriceOffer, Order } from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { PRINT } from "@/test/expressChatHarness";

/**
 * A price discussion as gridgo-api `docs/EXPRESS_API.md#price-discussion`
 * sends it (report 14BC3220): invented shop and times; the report's own
 * figures — 12 pages, ₱3.00 → ₱4.50 a page, fee ₱7.50 → ₱11.00, ₱65.00.
 */
const NOW = Date.now();
export const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();

export const DOCUMENTS = { type: "documents", code: "documents", unit: "page", unitCount: 12, requiresManualSelection: false };
export const PLANS = { type: "plans", code: "plans", unit: "sheet", unitCount: 2, requiresManualSelection: true };

export function priceOffer(overrides: Partial<ExpressPriceOffer> = {}): ExpressPriceOffer {
  return {
    id: "offer_1",
    source: "discussion",
    product: DOCUMENTS,
    sentAt: at(-30),
    reason: "heavy_ink_or_photos",
    note: "8 pages are full-page photos",
    oldPrice: { printingMinor: 3600, perUnitMinor: 300, gridgoFeeMinor: 750 },
    newPrice: { printingMinor: 5400, perUnitMinor: 450, gridgoFeeMinor: 1100 },
    extrasMinor: 0,
    deliveryFeeMinor: 0,
    totalMinor: 6500,
    ...overrides,
  };
}

export function discussion(overrides: Partial<ExpressPriceDiscussion> = {}): ExpressPriceDiscussion {
  return {
    status: "discussing",
    startedAt: at(-60),
    deadlineAt: at(211),
    listedPrintingMinor: 3600,
    product: DOCUMENTS,
    offer: null,
    resolvedAt: null,
    choiceDeadlineAt: null,
    destination: null,
    ...overrides,
  };
}

export function sentDiscussion(overrides: Partial<ExpressPriceDiscussion> = {}): ExpressPriceDiscussion {
  return discussion({ status: "price_sent", offer: priceOffer(), ...overrides });
}

/** The order while the shop discusses: its minute paused (`acceptBy: null`). */
export function discussingOrder(d: ExpressPriceDiscussion = discussion(), express: Partial<ExpressOrder> = {}): Order {
  return acceptFirstOrder(
    { artworkName: "Thesis_Ch3_Results.pdf" } as Partial<Order>,
    { acceptBy: null, printSettings: PRINT as never, product: d.product, priceDiscussion: d, ...express },
  );
}

/** No deal: a minute to choose where it goes. */
export function choiceOrder(status: "disagreed" | "timed_out" = "disagreed", express: Partial<ExpressOrder> = {}): Order {
  const d = sentDiscussion({ status, resolvedAt: at(-1), choiceDeadlineAt: at(59) });
  return discussingOrder(d, {
    reroute: {
      status: "discussion_choice",
      at: at(-1),
      expiresAt: at(59),
      nextOrderId: null,
      retryUntil: null,
      candidate: null,
      searchAway: null,
      options: ["same_price", "find_shop", "cancel"],
      excludedSupplierIds: ["shop_a"],
    },
    ...express,
  });
}

/** No deal on a Plans order: straight to the map. */
export function mapOrder(): Order {
  const d = sentDiscussion({ status: "disagreed", product: PLANS, offer: priceOffer({ product: PLANS }), destination: "map" });
  return discussingOrder(d, {
    reroute: {
      status: "discussion_map",
      at: at(-1),
      expiresAt: at(599),
      nextOrderId: null,
      retryUntil: null,
      candidate: null,
      searchAway: null,
      options: ["pick", "cancel"],
      excludedSupplierIds: ["shop_a"],
    },
  });
}

/** Chat rows as `GET /orders/:id/client-shop-chat` answers them. */
export const STARTED_LINE = {
  id: "m0",
  body: "The shop wants to discuss the price.",
  mine: false,
  senderFirstName: "Mila",
  senderShop: "Lantaw Prints",
  systemEvent: "price_discussion_started",
  createdAt: at(-60),
  attachments: [],
};

export function offerLine(offer: ExpressPriceOffer = priceOffer()) {
  return {
    id: offer.id,
    body: "New price",
    mine: false,
    senderFirstName: "Mila",
    senderShop: "Lantaw Prints",
    systemEvent: "price_offer",
    priceOffer: offer,
    createdAt: at(-30),
    attachments: [],
  };
}

/**
 * A shop's applied price changes as gridgo-api#570 records them: an agreed
 * card is `raised` (id = the card's), a lower price is `lowered` (id = its
 * chat line's). Figures: ₱65.00 agreed, then ₱29.00, then ₱25.00.
 */
export function raisedChange(offer: ExpressPriceOffer = priceOffer()) {
  return {
    id: offer.id,
    at: at(-20),
    direction: "raised",
    oldPrintingMinor: offer.oldPrice?.printingMinor ?? null,
    newPrintingMinor: offer.newPrice.printingMinor,
    perUnitMinor: offer.newPrice.perUnitMinor,
    gridgoFeeMinor: offer.newPrice.gridgoFeeMinor,
    extrasMinor: 0,
    oldTotalMinor: 4350,
    newTotalMinor: offer.totalMinor,
    reason: offer.reason,
    note: null,
    changedBy: { role: "supplier", firstName: "Mila", shop: "Lantaw Prints" },
    approvedBy: { role: "client" },
  };
}

export function loweredChange(overrides: Record<string, unknown> = {}) {
  return {
    id: "lower_1",
    at: at(-10),
    direction: "lowered",
    oldPrintingMinor: 5400,
    newPrintingMinor: 2400,
    perUnitMinor: 200,
    gridgoFeeMinor: 500,
    extrasMinor: 0,
    oldTotalMinor: 6500,
    newTotalMinor: 2900,
    reason: null,
    note: null,
    changedBy: { role: "supplier", firstName: "Mila", shop: "Lantaw Prints" },
    approvedBy: null,
    ...overrides,
  };
}

/** The chat line a lower price posts; an older GRIDGO sends no `priceChange`. */
export function loweredLine(change: ReturnType<typeof loweredChange> | null = loweredChange()) {
  return {
    id: (change?.id as string | undefined) ?? "lower_1",
    body: "The shop lowered the price.",
    mine: false,
    senderFirstName: "Mila",
    senderShop: "Lantaw Prints",
    systemEvent: "price_lowered",
    ...(change ? { priceChange: change } : {}),
    createdAt: (change?.at as string | undefined) ?? at(-10),
    attachments: [],
  };
}
