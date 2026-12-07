/**
 * "How soon do you need it?" — the one question before a document or plan
 * order picks its files (captain, 7 December 2026).
 *
 * Express and the regular order flow print the same kind of work, so the
 * client chooses between them up front instead of discovering the other way
 * only from the Express map. "As soon as possible" opens Express exactly as
 * before; "Plan it for later" starts the regular flow (date, delivery,
 * priorities, GRIDGO's match) for the same product.
 *
 * Pure: the screen is `app/request/how-soon.tsx`, the answer lives in
 * `store/howSoon.ts`, and the starts are `hooks/useStartPrintJob.ts`.
 */

import type { StoredFile } from "@/lib/api";
import { artworkCheckFailure } from "@/lib/artworkUpload";
import { DOCS_CATEGORY_CODE, EXPRESS_SUBCATEGORY_CODE } from "@/lib/docsPage";
import { PAPER_OPTIONS, type ExpressPlanType, type ExpressPrint } from "@/lib/express";
import { PLANS_CATEGORY_CODE, planTypeForName, planTypeParam } from "@/lib/planExpress";
import { canonicalCategoryCode, findCategory, type ProductCategory } from "@/lib/productCategories";
import type { ReorderAnswers } from "@/lib/reorder";

export type HowSoonAnswer = "soon" | "regular";

/** A product the regular flow starts on. */
export type PrintTarget = { category: string; subcategory: string };

/** The regular product that prints Express plans when no card names the plan type. */
export const PLANS_FALLBACK_SUBCATEGORY = "blueprint_cad_plotting";

export const HOW_SOON_TITLE = "How soon do you need it?";

/** The two choices, in the order they are drawn. No prices: those come with the shop. */
export const HOW_SOON_CHOICES: readonly { answer: HowSoonAnswer; label: string; line: string }[] = [
  { answer: "soon", label: "As soon as possible", line: "A shop near you prints it now. Ready in minutes." },
  { answer: "regular", label: "Plan it for later", line: "Pick the day you need it. GRIDGO finds the best shop for the job." },
];

/** The line under the title: what comes after either answer. */
export function howSoonLine(plan: ExpressPlanType | null): string {
  return plan ? "Your plan files come next." : "Your files come next.";
}

/** Whether starting this product asks the question first: plain document printing. */
export function asksHowSoon(categoryCode: string | null | undefined, subcategoryCode: string): boolean {
  return canonicalCategoryCode(categoryCode) === DOCS_CATEGORY_CODE && subcategoryCode === EXPRESS_SUBCATEGORY_CODE;
}

export type HowSoonParams = { plan?: ExpressPlanType; category?: string; subcategory?: string };

/**
 * The question's route. A plan card passes its own product, so "Plan it for
 * later" orders that card the regular way.
 */
export function howSoonHref(params: HowSoonParams = {}) {
  const defined = Object.fromEntries(Object.entries(params).filter(([, value]) => value != null)) as Record<string, string>;
  return { pathname: "/request/how-soon" as const, params: defined };
}

/** Reads the route's params back. */
export function readHowSoonParams(raw: Record<string, string | string[] | undefined>): {
  plan: ExpressPlanType | null;
  target: PrintTarget | null;
} {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || null;
  const category = one(raw.category);
  const subcategory = one(raw.subcategory);
  return { plan: planTypeParam(raw.plan), target: category && subcategory ? { category, subcategory } : null };
}

/**
 * The regular product for this order. Documents are Document printing; a plan
 * is the Specialized & prototyping card that prints that plan type (cards are
 * known by name, as `lib/planExpress.ts` reads them), else Blueprint & CAD
 * plotting, the product GRIDGO files Express plans under.
 */
export function regularTarget(plan: ExpressPlanType | null, tree: readonly ProductCategory[]): PrintTarget {
  if (!plan) return { category: DOCS_CATEGORY_CODE, subcategory: EXPRESS_SUBCATEGORY_CODE };
  const plans = findCategory([...tree], PLANS_CATEGORY_CODE);
  const card = plans?.subcategories.find((entry) => planTypeForName(entry.name) === plan);
  return { category: plans?.code ?? PLANS_CATEGORY_CODE, subcategory: card?.code ?? PLANS_FALLBACK_SUBCATEGORY };
}

/** The one plan type an Express order is printing, or null for documents or a mix. */
export function expressPlanOf(prints: readonly Pick<ExpressPrint, "product" | "planType">[]): ExpressPlanType | null {
  if (prints.length === 0 || !prints.every((print) => print.product === "plans")) return null;
  const types = new Set(prints.map((print) => print.planType));
  return types.size === 1 ? prints[0].planType : null;
}

/** Whether every print is a plan, of one type or several. */
export function allPlans(prints: readonly Pick<ExpressPrint, "product">[]): boolean {
  return prints.length > 0 && prints.every((print) => print.product === "plans");
}

export type ExpressCarry = {
  target: PrintTarget;
  files: { fileId: string; name: string; contentType: string }[];
  answers: ReorderAnswers;
};

/**
 * What "Order the regular way" brings from an Express order: every stored file
 * (the Artwork step attaches the ones the shop's product takes and says which
 * it does not), and for documents the paper and copies when every file shares
 * them. The shop's sheet takes an answer only where it offers the same one, so
 * nothing is guessed; the rest is asked again.
 */
export function expressCarry(
  prints: readonly ExpressPrint[],
  files: readonly Pick<StoredFile, "fileId" | "originalFilename" | "detectedContentType" | "state" | "artworkCheck">[],
  tree: readonly ProductCategory[],
): ExpressCarry {
  const plans = allPlans(prints);
  const target = plans
    ? regularTarget(expressPlanOf(prints) ?? null, tree)
    : regularTarget(null, tree);
  const papers = new Set(prints.map((print) => print.paper));
  const copies = new Set(prints.map((print) => print.copies));
  const paper = !plans && papers.size === 1 ? PAPER_OPTIONS.find((option) => option.value === prints[0].paper)?.label : undefined;
  return {
    target,
    files: files
      .filter((file) => file.state === "ready" && !artworkCheckFailure(file.artworkCheck))
      .map((file) => ({ fileId: file.fileId, name: file.originalFilename, contentType: file.detectedContentType })),
    answers: {
      // Copies are "how many" only on a per-page product, where pages come
      // from the file; anywhere else the sheet opens at the shop's own minimum.
      quantity: copies.size === 1 ? prints[0].copies : 1,
      pricingUnit: "per_page",
      packageQty: null,
      options: paper ? [{ groupName: null, label: paper }] : [],
      measurement: null,
      measureUnit: null,
    },
  };
}

/**
 * Said on the first regular screen after "Order the regular way", so nothing
 * the client set on Express disappears without a word.
 */
export function carriedFromExpressLine(fileCount: number, plans: boolean): string {
  const files =
    fileCount === 0 ? null : fileCount === 1 ? "Your file comes along to the Artwork step." : `Your ${fileCount} files come along to the Artwork step.`;
  const rest = plans
    ? "Size and colour are asked again for the shop GRIDGO finds."
    : "Paper and copies carry over where the shop offers the same. Colour, sides and pages are asked again.";
  return [files, rest].filter(Boolean).join(" ");
}
