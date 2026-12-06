import type { CatalogItem, CatalogOptionGroup } from "@/lib/api";

/**
 * Fixtures copied directly from `gridgo-api` `origin/dev` `publicCatalogItem`
 * output (PRs S1 #569, S1b #574, S2 #577). Every field matches the real server
 * client projection — nothing invented.
 */

const PDF_FORMAT = {
  code: "pdf",
  displayName: "PDF",
  inputKind: "file" as const,
  extensions: ["pdf"],
  mimeTypes: ["application/pdf"],
  active: true,
};

const CANVA_FORMAT = {
  code: "canva_link",
  displayName: "Canva link",
  inputKind: "url" as const,
  extensions: [],
  mimeTypes: [],
  active: true,
};

const BASE_SERVER_FIELDS = {
  supplierId: "supplier",
  supplierServiceId: "service_supplier",
  distanceZone: null,
  verified: true,
  effectivePriceMinor: null,
  clientEffectivePriceMinor: null,
  measurementKind: "none" as const,
  measureUnit: null,
  minimumWidthMilli: null,
  minimumHeightMilli: null,
  minimumLengthMilli: null,
  printerMaxWidthFeet: null,
  printLayouts: [],
  pricedByColour: false,
  oneColour: false,
  colourPricing: null,
  coverSpineForm: false,
  priceTiers: [],
  speedTiers: [],
  pricingBasis: "per_unit",
  turnaroundMode: "override" as const,
  productionDayMinutes: 600,
  rush: null,
  acceptedFormats: [CANVA_FORMAT, PDF_FORMAT],
  photos: [],
  prepSteps: [],
  version: 1,
  serviceVersion: 1,
};

/**
 * Flyers saved through Add products with 3 of 8 boxes filled:
 * A6 / One side (₱300 -> client ₱330), A5 / Two sides (₱650 -> ₱715), A4 / One side (₱900 -> ₱990).
 * Short is completely unpriced and must not be offered.
 */
export const FLYERS_PARTIAL: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_flyers",
  categoryCode: "marketing_collateral",
  subcategoryCode: "flyers",
  name: "Flyers",
  description: "A6 to A4, one or two sides",
  basePriceMinor: 30000,
  clientBasePriceMinor: 33000,
  fromPriceMinor: 30000,
  clientFromPriceMinor: 33000,
  pricingUnit: "per_package",
  packageQty: 100,
  minimumOrderQuantity: 1,
  unitName: "pack",
  minimumOrderPieces: 100,
  turnaroundDays: 3,
  minimumTurnaroundDays: 2,
  turnaroundMinutes: 1800,
  minimumTurnaroundMinutes: 1200,
  turnaroundHours: 30,
  table: {
    rowHeader: "Size",
    rows: [
      { key: "a6", label: "A6", hint: "postcard size", shopName: null },
      { key: "a5", label: "A5", hint: "half of A4", shopName: null },
      { key: "a4", label: "A4", hint: "whole sheet", shopName: null },
      { key: "short", label: "Short", hint: "8.5 × 11 in", shopName: null },
    ],
    columns: [
      { key: "one_side", label: "One side", hint: null },
      { key: "two_sides", label: "Two sides", hint: null },
    ],
    extraAxis: null,
  },
  optionGroups: [
    {
      id: "sci_ap_flyers_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_2",
          label: "A6 / One side",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "a6.one_side",
            axes: { row: "a6", column: "one_side" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_3",
          label: "A5 / Two sides",
          priceModifierMinor: 35000,
          clientPriceModifierMinor: 38500,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "a5.two_sides",
            axes: { row: "a5", column: "two_sides" },
          },
          sortOrder: 1,
        },
        {
          id: "sco_4",
          label: "A4 / One side",
          priceModifierMinor: 60000,
          clientPriceModifierMinor: 66000,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "a4.one_side",
            axes: { row: "a4", column: "one_side" },
          },
          sortOrder: 2,
        },
      ],
    },
  ],
};

/** Flyers with pack of 100 and minimum 200 pieces -> minimumOrderQuantity 2 packs. */
export const FLYERS_MIN_200: CatalogItem = {
  ...FLYERS_PARTIAL,
  id: "sci_ap_flyers_min200",
  minimumOrderQuantity: 2,
  minimumOrderPieces: 200,
  optionGroups: [
    {
      ...FLYERS_PARTIAL.optionGroups[0],
      id: "sci_ap_flyers_min200_template_variants",
      options: [
        {
          id: "sco_a6_1",
          label: "A6 / One side",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "a6.one_side",
            axes: { row: "a6", column: "one_side" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_a6_2",
          label: "A6 / Two sides",
          priceModifierMinor: 15000,
          clientPriceModifierMinor: 16500,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "a6.two_sides",
            axes: { row: "a6", column: "two_sides" },
          },
          sortOrder: 1,
        },
      ],
    },
  ],
};

/** Flyers sold per piece with minimum 100 pieces. */
export const FLYERS_PER_PIECE: CatalogItem = {
  ...FLYERS_PARTIAL,
  id: "sci_ap_flyers_pc",
  pricingUnit: "per_unit",
  packageQty: null,
  unitName: "pc",
  minimumOrderQuantity: 100,
  minimumOrderPieces: 100,
  basePriceMinor: 500,
  clientBasePriceMinor: 550,
  fromPriceMinor: 500,
  clientFromPriceMinor: 550,
};

/** Business cards sold per box of 100, min 100 pieces, 2–3 days. */
export const BUSINESS_CARDS: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_bc",
  categoryCode: "marketing_collateral",
  subcategoryCode: "business_cards",
  name: "Business cards",
  description: "Standard, matte, glossy, textured",
  basePriceMinor: 45000,
  clientBasePriceMinor: 49500,
  fromPriceMinor: 45000,
  clientFromPriceMinor: 49500,
  pricingUnit: "per_package",
  packageQty: 100,
  unitName: "box",
  minimumOrderQuantity: 1,
  minimumOrderPieces: 100,
  turnaroundDays: 3,
  minimumTurnaroundDays: 2,
  turnaroundMinutes: 1800,
  minimumTurnaroundMinutes: 1200,
  turnaroundHours: 30,
  table: {
    rowHeader: "Size",
    rows: [
      { key: "standard", label: "Standard", hint: null, shopName: null },
      { key: "matte", label: "Matte", hint: null, shopName: null },
      { key: "glossy", label: "Glossy", hint: null, shopName: null },
      { key: "textured", label: "Textured", hint: null, shopName: null },
    ],
    columns: [
      { key: "one_side", label: "One side", hint: null },
      { key: "two_sides", label: "Two sides", hint: null },
    ],
    extraAxis: null,
  },
  optionGroups: [
    {
      id: "sci_ap_bc_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_bc_1",
          label: "Matte / Two sides",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "matte.two_sides",
            axes: { row: "matte", column: "two_sides" },
          },
          sortOrder: 0,
        },
      ],
    },
  ],
};

/** ID photos sold per set, no minimum, same day. */
export const ID_PHOTOS: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_id_photos",
  supplierServiceId: "service_documents",
  categoryCode: "document_publication",
  subcategoryCode: "id_photos",
  name: "ID photos",
  description: "1×1, 2×2, passport",
  basePriceMinor: 5000,
  clientBasePriceMinor: 5500,
  fromPriceMinor: 5000,
  clientFromPriceMinor: 5500,
  pricingUnit: "per_unit",
  packageQty: null,
  unitName: "set",
  minimumOrderQuantity: null,
  minimumOrderPieces: null,
  turnaroundDays: null,
  minimumTurnaroundDays: null,
  turnaroundMinutes: 120,
  minimumTurnaroundMinutes: 120,
  turnaroundHours: 2,
  table: {
    rowHeader: "Size",
    rows: [
      { key: "1x1", label: "1×1", hint: "set of 8", shopName: null },
      { key: "2x2", label: "2×2", hint: "set of 4", shopName: null },
      { key: "passport", label: "Passport", hint: "35×45 mm, set of 4", shopName: null },
      { key: "mixed_set", label: "Mixed set", hint: "4 pcs 1×1 + 2 pcs 2×2", shopName: null },
    ],
    columns: [
      { key: "print_my_photo", label: "Print my photo", hint: null },
      { key: "shoot_in_shop", label: "Shoot in shop", hint: null },
    ],
    extraAxis: null,
  },
  optionGroups: [
    {
      id: "sci_ap_id_photos_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_id_1",
          label: "1×1 / Print my photo",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "1x1.print_my_photo",
            axes: { row: "1x1", column: "print_my_photo" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_id_2",
          label: "2×2 / Shoot in shop",
          priceModifierMinor: 5000,
          clientPriceModifierMinor: 5500,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "2x2.shoot_in_shop",
            axes: { row: "2x2", column: "shoot_in_shop" },
          },
          sortOrder: 1,
        },
      ],
    },
  ],
};

/** Shirts sold per shirt, min 12, 4–7 days. */
export const SHIRTS_PER_SHIRT: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_shirts",
  supplierServiceId: "service_merch",
  categoryCode: "corporate_event_merch",
  subcategoryCode: "custom_apparel",
  name: "Shirts",
  description: "Plain, sport, office",
  basePriceMinor: 25000,
  clientBasePriceMinor: 27500,
  fromPriceMinor: 25000,
  clientFromPriceMinor: 27500,
  pricingUnit: "per_unit",
  packageQty: null,
  unitName: "shirt",
  minimumOrderQuantity: 12,
  minimumOrderPieces: 12,
  turnaroundDays: 7,
  minimumTurnaroundDays: 4,
  turnaroundMinutes: 4200,
  minimumTurnaroundMinutes: 2400,
  turnaroundHours: 70,
  table: {
    rowHeader: "Shirt",
    rows: [
      { key: "plain_shirt", label: "Plain shirt", hint: "T-shirt, 220 GSM", shopName: null },
      { key: "sport_shirt", label: "Sport shirt", hint: "dri-fit, sublimation", shopName: null },
      { key: "office_shirt", label: "Office shirt", hint: "polo or uniform", shopName: null },
    ],
    columns: [
      { key: "front_only", label: "Front only", hint: null },
      { key: "front_back", label: "Front + back", hint: null },
    ],
    extraAxis: null,
  },
  optionGroups: [
    {
      id: "sci_ap_shirts_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_sh_1",
          label: "Plain shirt / Front only",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "plain_shirt.front_only",
            axes: { row: "plain_shirt", column: "front_only" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_sh_2",
          label: "Sport shirt / Front + back",
          priceModifierMinor: 10000,
          clientPriceModifierMinor: 11000,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "sport_shirt.front_back",
            axes: { row: "sport_shirt", column: "front_back" },
          },
          sortOrder: 1,
        },
      ],
    },
  ],
};

/** Shirts sold per dozen (pack of 12), minimum 30 pcs rounded up to 3 dozen (36 pcs). */
export const SHIRTS_DOZEN: CatalogItem = {
  ...SHIRTS_PER_SHIRT,
  id: "sci_ap_shirts_dozen",
  pricingUnit: "per_package",
  packageQty: 12,
  unitName: "dozen",
  minimumOrderQuantity: 3,
  minimumOrderPieces: 36,
  basePriceMinor: 240000,
  clientBasePriceMinor: 264000,
  fromPriceMinor: 240000,
  clientFromPriceMinor: 264000,
  optionGroups: [
    {
      ...SHIRTS_PER_SHIRT.optionGroups[0],
      id: "sci_ap_shirts_dozen_template_variants",
      options: [
        {
          id: "sco_dz_1",
          label: "Plain shirt / Front only",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "plain_shirt.front_only",
            axes: { row: "plain_shirt", column: "front_only" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_dz_2",
          label: "Sport shirt / Front + back",
          priceModifierMinor: 120000,
          clientPriceModifierMinor: 132000,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "sport_shirt.front_back",
            axes: { row: "sport_shirt", column: "front_back" },
          },
          sortOrder: 1,
        },
      ],
    },
  ],
};

/**
 * Stickers saved with 3 priced boxes across two sheet sizes (extraAxis):
 * A4 / Matte paper / Print only (₱30 -> ₱33)
 * A4 / Matte paper / Kiss cut (₱50 -> ₱55)
 * A3 / Vinyl / Die cut (₱120 -> ₱132)
 * Glossy paper and Clear are completely unpriced and must not be offered.
 */
export const STICKERS_EXTRA: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_stickers",
  categoryCode: "marketing_collateral",
  subcategoryCode: "stickers_packaging_labels",
  name: "Stickers & labels",
  description: "Sheets, vinyl, die-cut",
  basePriceMinor: 3000,
  clientBasePriceMinor: 3300,
  fromPriceMinor: 3000,
  clientFromPriceMinor: 3300,
  pricingUnit: "per_unit",
  packageQty: null,
  unitName: "sheet",
  minimumOrderQuantity: 1,
  minimumOrderPieces: 1,
  turnaroundDays: 1,
  minimumTurnaroundDays: 1,
  turnaroundMinutes: 600,
  minimumTurnaroundMinutes: 600,
  turnaroundHours: 10,
  table: {
    rowHeader: "Sticker",
    rows: [
      { key: "matte_paper", label: "Matte paper", hint: "sticker paper", shopName: null },
      { key: "glossy_paper", label: "Glossy paper", hint: "sticker paper", shopName: null },
      { key: "vinyl", label: "Vinyl", hint: "waterproof", shopName: null },
      { key: "clear", label: "Clear", hint: "see-through", shopName: null },
    ],
    columns: [
      { key: "print_only", label: "Print only", hint: null },
      { key: "kiss_cut", label: "Kiss cut", hint: null },
      { key: "die_cut", label: "Die cut", hint: null },
    ],
    extraAxis: {
      key: "sheet_size",
      label: "Sheet size",
      values: [
        { key: "a4", label: "A4", hint: null },
        { key: "a3", label: "A3", hint: null },
      ],
    },
  },
  optionGroups: [
    {
      id: "sci_ap_stickers_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_st_1",
          label: "A4 / Matte paper / Print only",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "matte_paper.print_only.a4",
            axes: { row: "matte_paper", column: "print_only", extra: "a4" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_st_2",
          label: "A4 / Matte paper / Kiss cut",
          priceModifierMinor: 2000,
          clientPriceModifierMinor: 2200,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "matte_paper.kiss_cut.a4",
            axes: { row: "matte_paper", column: "kiss_cut", extra: "a4" },
          },
          sortOrder: 1,
        },
        {
          id: "sco_st_3",
          label: "A3 / Vinyl / Die cut",
          priceModifierMinor: 9000,
          clientPriceModifierMinor: 9900,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "vinyl.die_cut.a3",
            axes: { row: "vinyl", column: "die_cut", extra: "a3" },
          },
          sortOrder: 2,
        },
      ],
    },
  ],
};

/** Custom package unit: "ream" of 500, min 500 pieces (1 ream). */
export const CUSTOM_PACK_UNIT: CatalogItem = {
  ...FLYERS_PARTIAL,
  id: "sci_ap_custom_ream",
  pricingUnit: "per_package",
  packageQty: 500,
  unitName: "ream",
  minimumOrderQuantity: 1,
  minimumOrderPieces: 500,
  basePriceMinor: 120000,
  clientBasePriceMinor: 132000,
  fromPriceMinor: 120000,
  clientFromPriceMinor: 132000,
  optionGroups: [
    {
      ...FLYERS_PARTIAL.optionGroups[0],
      id: "sci_ap_custom_ream_template_variants",
      options: [FLYERS_PARTIAL.optionGroups[0].options[2]],
    },
  ],
};

/** Custom single unit: "roll" with no pack count. */
export const CUSTOM_SINGLE_UNIT: CatalogItem = {
  ...SHIRTS_PER_SHIRT,
  id: "sci_ap_custom_roll",
  name: "Roll stickers",
  pricingUnit: "per_unit",
  packageQty: null,
  unitName: "roll",
  minimumOrderQuantity: null,
  minimumOrderPieces: null,
};

/** Per-page projection shape (`unitName: "page"`, `pricingUnit: "per_page"`). */
export const DOCS_PAGE: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_docs",
  supplierServiceId: "service_documents",
  categoryCode: "document_publication",
  subcategoryCode: "document_printing",
  name: "Document printing",
  description: "A4, Short, Long, A3 · B&W or colour",
  basePriceMinor: 300,
  clientBasePriceMinor: 330,
  fromPriceMinor: 300,
  clientFromPriceMinor: 330,
  pricingUnit: "per_page",
  packageQty: null,
  measurementKind: "pages",
  unitName: "page",
  minimumOrderQuantity: null,
  minimumOrderPieces: null,
  turnaroundDays: null,
  minimumTurnaroundDays: null,
  turnaroundMinutes: 15,
  minimumTurnaroundMinutes: 15,
  turnaroundHours: 0.25,
  table: {
    rowHeader: "Per page",
    rows: [
      { key: "bw", label: "B&W", hint: "black text", shopName: null },
      { key: "light", label: "Light colour", hint: null, shopName: null },
      { key: "full", label: "Full colour", hint: null, shopName: null },
    ],
    columns: [
      { key: "a4", label: "A4", hint: null },
      { key: "short", label: "Short", hint: null },
      { key: "long", label: "Long", hint: null },
      { key: "a3", label: "A3", hint: null },
    ],
    extraAxis: null,
  },
  optionGroups: [
    {
      id: "sci_ap_docs_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_doc_1",
          label: "B&W / A4",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "bw.a4",
            axes: { row: "bw", column: "a4" },
          },
          sortOrder: 0,
        },
      ],
    },
  ],
};

/** Listing with renamed row (`shopName`) and repeated row labels (`Whiteprint`). */
export const RENAMED_ROWS: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_ap_renamed",
  supplierServiceId: "service_plans",
  categoryCode: "specialized_prototyping",
  subcategoryCode: "blueprint_cad_plotting",
  name: "Plans",
  description: "Whiteprint, Blueprint",
  basePriceMinor: 3000,
  clientBasePriceMinor: 3300,
  fromPriceMinor: 3000,
  clientFromPriceMinor: 3300,
  pricingUnit: "per_unit",
  packageQty: null,
  unitName: "sheet",
  minimumOrderQuantity: null,
  minimumOrderPieces: null,
  turnaroundDays: null,
  minimumTurnaroundDays: null,
  turnaroundMinutes: 60,
  minimumTurnaroundMinutes: 60,
  turnaroundHours: 1,
  table: {
    rowHeader: "Per sheet",
    rows: [
      { key: "whiteprint_bw", label: "Whiteprint", hint: "B&W lines", shopName: null },
      { key: "whiteprint_colour", label: "Whiteprint", hint: "colour lines", shopName: null },
      { key: "blue_ink", label: "Blue ink", hint: "on white paper", shopName: null },
      { key: "blue_paper", label: "Blue paper", hint: null, shopName: "Blueprint" },
    ],
    columns: [
      { key: "a2_20x30", label: "A2", hint: "20×30" },
      { key: "a1_24x36", label: "A1", hint: "24×36" },
    ],
    extraAxis: null,
  },
  optionGroups: [
    {
      id: "sci_ap_renamed_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_pl_1",
          label: "Whiteprint (B&W lines) / A1",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "whiteprint_bw.a1_24x36",
            axes: { row: "whiteprint_bw", column: "a1_24x36" },
          },
          sortOrder: 0,
        },
        {
          id: "sco_pl_2",
          label: "Blueprint (Blue paper) / A1",
          priceModifierMinor: 3000,
          clientPriceModifierMinor: 3300,
          priceMultiplierBps: null,
          specBinding: {
            fieldCode: "add_products_box",
            value: "blue_paper.a1_24x36",
            axes: { row: "blue_paper", column: "a1_24x36" },
          },
          sortOrder: 1,
        },
      ],
    },
  ],
};

/** Legacy listing without unitName, minimumOrderPieces, table, or axes. */
export const LEGACY_FLYERS: CatalogItem = {
  ...BASE_SERVER_FIELDS,
  id: "sci_legacy_flyers",
  categoryCode: "marketing_collateral",
  subcategoryCode: "flyers",
  name: "Classic Flyers",
  description: "Existing shop listing",
  basePriceMinor: 40000,
  clientBasePriceMinor: 44000,
  fromPriceMinor: 40000,
  clientFromPriceMinor: 44000,
  pricingUnit: "per_package",
  packageQty: 100,
  minimumOrderQuantity: 2,
  turnaroundDays: 2,
  turnaroundHours: 20,
  optionGroups: [
    {
      id: "grp_size",
      name: "Size",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "opt_a5",
          label: "A5",
          priceModifierMinor: 0,
          clientPriceModifierMinor: 0,
          specBinding: { fieldCode: "size", value: "A5" },
          sortOrder: 0,
        },
        {
          id: "opt_a4",
          label: "A4",
          priceModifierMinor: 5000,
          clientPriceModifierMinor: 5500,
          specBinding: { fieldCode: "size", value: "A4" },
          sortOrder: 1,
        },
      ],
    } satisfies CatalogOptionGroup,
  ],
};

/** Older server payload: omits client* fields as well as Add products fields. */
export const OLD_SERVER_LISTING: CatalogItem = {
  ...LEGACY_FLYERS,
  id: "sci_old_server",
  name: "Older Server Flyers",
  clientBasePriceMinor: undefined,
  clientFromPriceMinor: undefined,
  clientEffectivePriceMinor: undefined,
  pricingUnit: "per_unit",
  packageQty: null,
  minimumOrderQuantity: null,
  turnaroundDays: undefined,
  turnaroundHours: 20,
  optionGroups: [
    {
      ...LEGACY_FLYERS.optionGroups[0],
      options: LEGACY_FLYERS.optionGroups[0].options.map(({ clientPriceModifierMinor: _drop, ...option }) => option),
    },
  ],
};

/**
 * Bracket-fee fixtures matching gridgo-api's default schedule (45% up to
 * ₱2,000, 25% up to ₱20,000, 15% above): each box's `clientBasePriceMinor` and
 * `clientPriceModifierMinor` are marked up independently from zero, so adding
 * them diverges from the server's `POST /me/catalog-quotes` price above ₱2,000.
 */
export function bracketFeeListing({
  id,
  basePriceMinor,
  clientBasePriceMinor,
  chosenBoxPriceMinor,
  clientModifierMinor,
}: {
  id: string;
  basePriceMinor: number;
  clientBasePriceMinor: number;
  chosenBoxPriceMinor: number;
  clientModifierMinor: number;
}): CatalogItem {
  return {
    ...SHIRTS_DOZEN,
    id,
    minimumOrderQuantity: 1,
    minimumOrderPieces: 12,
    basePriceMinor,
    clientBasePriceMinor,
    fromPriceMinor: basePriceMinor,
    clientFromPriceMinor: clientBasePriceMinor,
    optionGroups: [
      {
        ...SHIRTS_DOZEN.optionGroups[0],
        id: `${id}_template_variants`,
        options: [
          {
            id: `${id}_base`,
            label: "Plain shirt / Front only",
            priceModifierMinor: 0,
            clientPriceModifierMinor: 0,
            priceMultiplierBps: null,
            specBinding: {
              fieldCode: "add_products_box",
              value: "plain_shirt.front_only",
              axes: { row: "plain_shirt", column: "front_only" },
            },
            sortOrder: 0,
          },
          {
            id: `${id}_chosen`,
            label: "Sport shirt / Front + back",
            priceModifierMinor: chosenBoxPriceMinor - basePriceMinor,
            clientPriceModifierMinor: clientModifierMinor,
            priceMultiplierBps: null,
            specBinding: {
              fieldCode: "add_products_box",
              value: "sport_shirt.front_back",
              axes: { row: "sport_shirt", column: "front_back" },
            },
            sortOrder: 1,
          },
        ],
      },
    ],
  };
}
