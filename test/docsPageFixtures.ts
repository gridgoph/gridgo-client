import type { CatalogItem, ExpressShop, ShopBoard } from "@/lib/api";
import type { ProductCategory } from "@/lib/productCategories";

/** Invented sample data for the Docs page (32D616D3): no real shop, price or place. */
export function docsItem(
  subcategoryCode: string,
  patch: Partial<CatalogItem> & { clientFromPriceMinor?: number | null } = {},
): CatalogItem {
  return {
    id: `sci_${subcategoryCode}`,
    supplierId: "user_shop_a",
    supplierServiceId: "svc",
    categoryCode: "document_publication",
    subcategoryCode,
    name: subcategoryCode,
    description: null,
    basePriceMinor: 1000,
    fromPriceMinor: 1000,
    clientFromPriceMinor: 1100,
    effectivePriceMinor: null,
    pricingUnit: "per_unit",
    packageQty: null,
    measurementKind: "none",
    measureUnit: null,
    minimumWidthMilli: null,
    minimumHeightMilli: null,
    minimumLengthMilli: null,
    minimumOrderQuantity: null,
    priceTiers: [],
    speedTiers: [],
    pricingBasis: "per_unit",
    turnaroundMode: "override",
    turnaroundHours: 10,
    rush: null,
    acceptedFormats: [],
    photos: [],
    prepSteps: [],
    optionGroups: [],
    version: 1,
    serviceVersion: 1,
    ...patch,
  } as CatalogItem;
}

export function docsBoard(supplierId: string, items: CatalogItem[]): ShopBoard {
  return {
    supplierId,
    shopName: "Sample Board",
    shop: null,
    media: [],
    categories: ["document_publication"],
    services: [
      {
        id: `svc_${supplierId}`,
        version: 1,
        categoryCode: "document_publication",
        pricingBasis: "per_unit",
        turnaroundHours: 10,
        acceptedFormats: [],
        items: items.map((item) => ({ ...item, supplierId })),
      },
    ],
  } as ShopBoard;
}

export const DOCS_CATEGORY: ProductCategory = {
  code: "document_publication",
  name: "Documents & Publications",
  bestFor: "Students and offices",
  subcategories: [
    { code: "document_printing", name: "Document printing", examples: "B&W or colour", productFamilyIds: [] },
    { code: "booklets", name: "Booklets", examples: "Handouts", productFamilyIds: [] },
    { code: "risograph", name: "Risograph printing", examples: "Exam papers", productFamilyIds: [] },
    { code: "binding_hardbound", name: "Binding & hardbound", examples: "Thesis hardbound", productFamilyIds: [] },
    { code: "id_photos", name: "ID photos", examples: "1x1, 2x2 and passport", productFamilyIds: [] },
  ],
} as ProductCategory;

/** Two sample boards: Express pages on both, booklets on both, hardbound on one, nothing for risograph. */
export function docsBoards(): ShopBoard[] {
  return [
    docsBoard("user_shop_a", [
      docsItem("document_printing", { id: "sci_express_a", pricingUnit: "per_page", fromPriceMinor: 200, clientFromPriceMinor: 290 }),
      docsItem("booklets", { id: "sci_booklet_a", fromPriceMinor: 3500, clientFromPriceMinor: 3800, turnaroundHours: 20 }),
      docsItem("binding_hardbound", { id: "sci_hard_a", fromPriceMinor: 35000, clientFromPriceMinor: 36000, turnaroundHours: 20, minimumTurnaroundHours: 10 } as never),
    ]),
    docsBoard("user_shop_b", [
      docsItem("document_printing", { id: "sci_express_b", pricingUnit: "per_page", fromPriceMinor: 300, clientFromPriceMinor: 400 }),
      docsItem("booklets", { id: "sci_booklet_b", fromPriceMinor: 3000, clientFromPriceMinor: 3300, turnaroundHours: 30 }),
      docsItem("id_photos", { id: "sci_id_b", fromPriceMinor: 2000, clientFromPriceMinor: 2200 }),
    ]),
  ];
}

export function expressShop(supplierId: string, readyAt: string | null, patch: Partial<ExpressShop> = {}): ExpressShop {
  return {
    supplierId,
    catalogItemIds: [supplierId === "user_shop_a" ? "sci_express_a" : "sci_express_b"],
    name: "Sample Copy Shop",
    address: "Sample Street",
    location: { lat: 7.06, lng: 125.6 },
    distanceMeters: 300,
    rating: null,
    jobsAhead: 0,
    readyAt,
    isNew: false,
    busy: false,
    ...patch,
  } as ExpressShop;
}
