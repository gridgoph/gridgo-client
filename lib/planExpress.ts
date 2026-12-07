/**
 * Plans on Specialized & Prototyping go to Express (issue report 35BF569B,
 * gridgo-client#505).
 *
 * Whiteprint and the two Digital Blueprint cards print in minutes through
 * Express Plans, so they open Express "Your files" with the plan type already
 * chosen instead of the scheduling flow. Every other specialty product keeps
 * the scheduling flow.
 *
 * A card is recognised by its name, the way the report names it. The
 * catalogue's subcategory codes for these three were made by hand and do not
 * say which paper they are, so a code table would be a guess.
 */

import { canonicalCategoryCode } from "@/lib/productCategories";
import type { ExpressPlanType } from "@/lib/express";

export const PLANS_CATEGORY_CODE = "specialized_prototyping";

/**
 * "Quoted by operations" (and the one-off quote invite) on Specialized &
 * Prototyping. Off while GRIDGO is focused on students; turn it back on here.
 */
export const SHOW_SPECIALIZED_QUOTES = false;

/** The green line that replaces "Prints in 1 working day". */
export const PLAN_READY_LINE = "Ready in minutes";

/** Each plan type's line under the card name, and under the enlarged sample. */
const PLAN_LINES: Record<ExpressPlanType, string> = {
  whiteprint: "Large-format architectural and engineering plans",
  blue_ink: "Blue ink on white paper",
  blue_paper: "Blue ink on blue paper",
};

export type PlanExpress = { planType: ExpressPlanType; line: string };

function words(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** The Express plan type a card name prints as, or null for anything else. */
export function planTypeForName(name: string): ExpressPlanType | null {
  const text = ` ${words(name)} `;
  if (text.includes(" blueprint ")) {
    if (text.includes(" blue paper ")) return "blue_paper";
    if (text.includes(" white paper ")) return "blue_ink";
    return null;
  }
  return text.includes(" whiteprint ") ? "whiteprint" : null;
}

/** Whether this card on this category page opens Express Plans, and how it reads. */
export function planExpressFor(
  categoryCode: string | null | undefined,
  subcategory: { name: string },
): PlanExpress | null {
  if (canonicalCategoryCode(categoryCode) !== PLANS_CATEGORY_CODE) return null;
  const planType = planTypeForName(subcategory.name);
  return planType ? { planType, line: PLAN_LINES[planType] } : null;
}

/** Whether a category page shows the quotes Operations makes. */
export function showsOperationsQuotes(categoryCode: string | null | undefined): boolean {
  return SHOW_SPECIALIZED_QUOTES || canonicalCategoryCode(categoryCode) !== PLANS_CATEGORY_CODE;
}

/**
 * Express "Your files", opened on Plans of this type. A plan card passes its
 * own product too, so "Order the regular way" orders that same card; the
 * question passes `from` so Express knows it is the question's child.
 */
export function expressPlanHref(
  planType: ExpressPlanType,
  card?: { category: string; subcategory: string } | null,
  from?: "how-soon",
) {
  return {
    pathname: "/express" as const,
    params: { plan: planType, ...(card ? { category: card.category, subcategory: card.subcategory } : {}), ...(from ? { from } : {}) },
  };
}

/** The `plan` param Express was opened with, if it names a plan type. */
export function planTypeParam(value: unknown): ExpressPlanType | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "whiteprint" || raw === "blue_ink" || raw === "blue_paper" ? raw : null;
}

/** The Files step's line before a plan card's first file. */
export function planFilesLine(planType: ExpressPlanType): string {
  const prints = planType === "whiteprint" ? "Prints as a whiteprint" : `Prints in ${PLAN_LINES[planType].toLowerCase()}`;
  return `${prints}. PDF or photos; we read the size from your file.`;
}
