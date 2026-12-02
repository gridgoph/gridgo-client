import { PRODUCT_CATEGORY_SEED } from "@/data/productCategories";
import type { ProductCategory } from "@/lib/productCategories";

/**
 * Specialized & Prototyping as Operations has it today (gridgo-client#505):
 * the three plan cards, under the hand-made codes they really carry, beside a
 * 3D printing card on a board and packaging that only Operations quotes.
 */
export const PLANS_TREE: ProductCategory[] = PRODUCT_CATEGORY_SEED.map((category) =>
  category.code !== "specialized_prototyping"
    ? category
    : {
        ...category,
        name: "Specialized & Prototyping Services",
        subcategories: [
          { code: "blueprint_cad_plotting", name: "Whiteprint", examples: "Large-format architectural/engineering plans", productFamilyIds: [] },
          { code: "blue_print", name: "Digital Blueprint (White paper)", examples: "Blueprint, Blue Ink on White Paper", productFamilyIds: [] },
          { code: "digital_blueprint_white_paper", name: "Digital Blueprint (Blue paper)", examples: "Blueprint, Blue Ink on Blue Paper", productFamilyIds: [] },
          { code: "three_d_printing_scale_models", name: "3D Printing & Scale Models", examples: "Rapid prototyping", productFamilyIds: [] },
          { code: "packaging_box_production", name: "Packaging & Box Production", examples: "Custom product boxes", productFamilyIds: [] },
        ],
      },
);

function listing(subcategoryCode: string, name: string, fromPriceMinor: number) {
  return {
    id: `sci_${subcategoryCode}`,
    supplierId: "user_plans",
    supplierServiceId: "svc_plans",
    categoryCode: "specialized_prototyping",
    subcategoryCode,
    name,
    description: null,
    basePriceMinor: fromPriceMinor,
    fromPriceMinor,
    clientFromPriceMinor: fromPriceMinor,
    effectivePriceMinor: null,
    pricingUnit: "per_page" as const,
    packageQty: null,
    pricingBasis: "per_page",
    turnaroundMode: "override" as const,
    turnaroundDays: 1,
    rush: null,
    acceptedFormats: [],
    photos: [
      {
        fileId: `photo_${subcategoryCode}`,
        url: `/catalog/media/photo_${subcategoryCode}`,
        downloadUrl: `https://media.gridgo.test/${subcategoryCode}.jpg`,
        downloadUrlExpiresAt: "2099-01-01T00:00:00.000Z",
        altText: `${name} sample`,
      },
    ],
    prepSteps: [],
    optionGroups: [],
    version: 1,
    serviceVersion: 1,
  };
}

export const PLANS_SHOP = {
  supplierId: "user_plans",
  shopName: "Plan shop",
  shop: { lat: 7.0731, lng: 125.6128, label: "Davao City" },
  media: [],
  categories: ["specialized_prototyping"],
  itemCount: 4,
};

export const PLANS_BOARD = {
  ...PLANS_SHOP,
  services: [
    {
      id: "svc_plans",
      version: 1,
      categoryCode: "specialized_prototyping",
      pricingBasis: "per_page",
      turnaroundDays: 1,
      acceptedFormats: ["pdf"],
      items: [
        listing("blueprint_cad_plotting", "Whiteprint", 3600),
        listing("blue_print", "Digital Blueprint (White Paper)", 3000),
        listing("digital_blueprint_white_paper", "Digital Blueprint (Blue Paper)", 3600),
        listing("three_d_printing_scale_models", "3D print", 50000),
      ],
    },
  ],
};
