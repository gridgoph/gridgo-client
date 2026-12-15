import type { BigOrderCheck, BigOrderItem, CartLineRecord, StoredFile } from "@/lib/api";
import { filePageCount, printedPages, type ExpressPrint } from "@/lib/express";
import { orderProduct } from "@/lib/expressPreview";

function positive(value: number | null | undefined): value is number {
  return value != null && Number.isSafeInteger(value) && value > 0;
}

/** Match checkout's units within a single order. The API resolves and sums services. */
export function cartLimitItems(lines: CartLineRecord[]): BigOrderItem[] {
  // The check route accepts 50 items. Combine repeated listings before sending.
  const items = new Map<string, BigOrderItem>();
  for (const { listing, quantity, colourPricing, documentPages, measurement } of lines) {
    if (!listing || !positive(quantity)) continue;
    const serviceId = listing.templateData?.addProductsServiceId;
    if (!serviceId && !listing.subcategoryCode) continue;
    let units = quantity;
    if (listing.pricingUnit === "per_page") {
      const pages = positive(documentPages?.printed) ? documentPages.printed : measurement?.pages;
      units = positive(colourPricing?.totalSheets) ? colourPricing.totalSheets : quantity * (positive(pages) ? pages : 1);
    } else if (listing.pricingUnit === "per_package" && positive(listing.packageQty)) {
      units *= listing.packageQty;
    }
    const key = serviceId ? `id:${serviceId}` : `sub:${listing.subcategoryCode}`;
    const previous = items.get(key)?.quantity ?? 0;
    items.set(key, {
      ...(serviceId ? { serviceId } : { subcategoryCode: listing.subcategoryCode }),
      quantity: Math.min(previous + units, Number.MAX_SAFE_INTEGER),
    });
  }
  return [...items.values()];
}

export function expressLimitItems(prints: ExpressPrint[], files: StoredFile[], printedTotal?: number | null): BigOrderItem[] {
  if (!prints.length) return [];
  let quantity = printedTotal;
  if (!positive(quantity)) {
    quantity = 0;
    for (const print of prints) {
      const file = files.find((row) => row.fileId === print.fileId);
      const pages = file && filePageCount(file);
      if (!pages) return [];
      quantity += printedPages(pages, print);
    }
  }
  return positive(quantity) ? [{ express: orderProduct(prints), quantity }] : [];
}

export function bigOrderLine(check: BigOrderCheck): string {
  return check.triggers.map(({ serviceName, orderedQuantity, limitUnit }) =>
    `${serviceName} · ${orderedQuantity.toLocaleString("en-PH")} ${limitUnit}`
  ).join(" • ");
}
