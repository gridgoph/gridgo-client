import type { Order, ProductionItem } from "@/lib/api";
import { quantityModeLabel } from "@/lib/colourPricing";
import { layoutLabel } from "@/lib/printLayout";

/** A multi-line regular order can arrive titled after only its first product.
 * Keep a custom job name and Express file group intact. */
export function orderDisplayTitle(order: Pick<Order, "title" | "productionItems" | "expressOrder">): string {
  const items = order.productionItems ?? [];
  if (order.expressOrder || items.length < 2 || items[0].itemName !== order.title) return order.title;
  const next = items[1].itemName?.trim();
  if (items.length === 2 && next && next !== order.title && next.length <= 35) {
    return `${order.title} + ${next}`;
  }
  return `${order.title} + ${items.length - 1} more`;
}

export type SpecValue = { label: string; value: string };
export function readableSpec(value: string): string {
  return value.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
}

/** Production values only. Money and evidence never become specification rows. */
export function productionSpecRows(item: ProductionItem, describeValue: (value: string) => string = readableSpec): SpecValue[] {
  const rows: SpecValue[] = [{ label: "Quantity", value: String(item.quantity) }];
  // Copies or sets (gridgo-api docs/COLOUR_PRICING_API.md): how the sheets are collated.
  const mode = quantityModeLabel(item.quantityMode);
  if (mode) rows.push({ label: "Copies", value: mode });
  if (mode && item.totalSheets != null) rows.push({ label: "Sheets", value: String(item.totalSheets) });
  if (item.pricingUnit) rows.push({ label: "Unit", value: readableSpec(item.pricingUnit) });
  if (item.packageQty) rows.push({ label: "Pack size", value: String(item.packageQty) });
  if (item.documentPages) {
    rows.push({ label: "File pages", value: String(item.documentPages.total) });
    rows.push({ label: "Pages to print", value: item.documentPages.range ?? "All pages" });
    rows.push({ label: "Pages per copy", value: String(item.documentPages.printed) });
  }
  const measurement = item.measurement;
  if (measurement) {
    if (measurement.pages != null && !item.documentPages) rows.push({ label: "Pages", value: String(measurement.pages) });
    for (const [key, label] of [["widthMilli", "Width"], ["heightMilli", "Height"], ["lengthMilli", "Length"]] as const) {
      const value = measurement[key];
      if (value != null) rows.push({ label, value: `${value / 1000}${measurement.unit ? ` ${measurement.unit}` : " (unit not recorded)"}` });
    }
  }
  for (const [key, value] of Object.entries(item.structuredSpec ?? {})) {
    if (/price|cost|amount|payment|commission|settlement|receipt|file|token|secret/i.test(key)) continue;
    const text = typeof value === "string" ? describeValue(value) : typeof value === "number" ? String(value) : typeof value === "boolean" ? (value ? "Yes" : "No") : null;
    if (!text) continue;
    const label = readableSpec(key);
    rows.push({ label: label.charAt(0).toUpperCase() + label.slice(1), value: text });
  }
  for (const option of item.options ?? []) {
    if (option.label) rows.push({ label: option.groupName || "Selected option", value: option.label });
  }
  // How the file sits on the paper, as agreed at checkout (gridgo-client#245).
  if (item.printLayout) rows.push({ label: "Layout", value: layoutLabel(item.printLayout) });
  return rows;
}

export function orderProductionItems(order: Pick<Order, "id" | "title" | "quantity" | "size" | "material" | "finish" | "productionItems">): ProductionItem[] {
  if (order.productionItems?.length) return order.productionItems;
  return [{ id: order.id, itemName: order.title, quantity: order.quantity, pricingUnit: null, packageQty: null, measurement: null,
    structuredSpec: { size: order.size, material: order.material, finish: order.finish }, options: [], artworkFileId: null, mockupFileId: null }];
}
