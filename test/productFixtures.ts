import type { Order, ProductionItem } from "@/lib/api";

/** Confirmed shop product choices as GRIDGO freezes them on an order. */
export const base = { productId: "prod_stickers", version: 3, name: "Round stickers", description: "Vinyl" };
export const TWO_PACKS = {
  ...base, mode: "pack", quantity: 2, packQty: 50, rush: true,
  choices: [{ id: "a", group: "Finish", name: "Matte" }, { id: "b", group: "Coating", name: "Matte" }],
};
export const BIG = { ...TWO_PACKS, quantity: 20 };
export const AREA = { ...base, name: "Banner", mode: "area", quantity: 3, widthMilli: 3000, heightMilli: 2500, unit: "foot", choices: [] };
export const LENGTH = { ...base, name: "Ribbon", mode: "length", quantity: 1, lengthMilli: 5500, unit: "metre", choices: [] };
export const TABLE = { ...base, name: "Cards", mode: "table", quantity: 100, cellId: "c", size: "A6", material: "Card", choices: [] };
export const REAM = { ...base, name: "Bond paper", mode: "unit", quantity: 3, unit: "ream", choices: [] };
export const JOB = { ...base, name: "Booth", mode: "job", quantity: 1, choices: [] };
export const ASK = { ...base, name: "Shirts", mode: "ask", quantity: 50, choices: [{ id: "c", group: "Color", name: "White" }] };
export const TERMS = { use: "Team event", placement: "outdoor", recommendedOptions: "Heavy cotton" };

export const productItem = (productSelection: unknown, quantity: number, extra = {}) => ({
  id: "line_1", itemName: "Round stickers", quantity, pricingUnit: "whole_job", packageQty: null, measurement: null,
  structuredSpec: {}, options: [], artworkFileId: null, mockupFileId: null, productSelection, ...extra,
}) as unknown as ProductionItem;
export const productOrder = (productionItems: ProductionItem[], extra = {}) => ({
  id: "ord_1", expressOrder: null, title: "Round stickers", size: "", quantity: productionItems[0]?.quantity ?? 1, unit: "", productionItems, ...extra,
}) as unknown as Order;
