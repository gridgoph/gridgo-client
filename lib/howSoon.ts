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
import type { ExpressPlanType, ExpressPrint } from "@/lib/express";
import { PLANS_CATEGORY_CODE, planTypeForName, planTypeParam } from "@/lib/planExpress";
import { canonicalCategoryCode, findCategory, type ProductCategory } from "@/lib/productCategories";
import type { ReorderAnswers } from "@/lib/reorder";

export type HowSoonAnswer = "soon" | "regular";

/** A product the regular flow starts on. */
export type PrintTarget = { category: string; subcategory: string };

/** The regular product that prints Express plans when no card names the plan type. */
export const PLANS_FALLBACK_SUBCATEGORY = "blueprint_cad_plotting";
const PLANS_FALLBACK_NAME = "Blueprint & CAD plotting";
const DOCUMENTS_NAME = "Document printing";

export const HOW_SOON_TITLE = "How soon do you need it?";

/**
 * The two choices, in the order they are drawn. No prices, and no promise of
 * a shop before one is found: Express shows who can print it, and the regular
 * way asks for the day first.
 */
export const HOW_SOON_CHOICES: readonly { answer: HowSoonAnswer; label: string; line: string }[] = [
  { answer: "soon", label: "As soon as possible", line: "See shops near you that can print it now." },
  { answer: "regular", label: "Plan it for later", line: "Pick a day. GRIDGO finds the best shop for the job." },
];

/** Whether starting this product asks the question first: plain document printing. */
export function asksHowSoon(categoryCode: string | null | undefined, subcategoryCode: string): boolean {
  return canonicalCategoryCode(categoryCode) === DOCS_CATEGORY_CODE && subcategoryCode === EXPRESS_SUBCATEGORY_CODE;
}

export type HowSoonParams = { plan?: ExpressPlanType; category?: string; subcategory?: string };

/**
 * The question's route. A plan card passes its own product, so either answer
 * keeps that card: Express carries it to "Order the regular way", and "Plan it
 * for later" orders it the regular way.
 */
export function howSoonHref(params: HowSoonParams = {}) {
  const defined = Object.fromEntries(Object.entries(params).filter(([, value]) => value != null)) as Record<string, string>;
  return { pathname: "/request/how-soon" as const, params: defined };
}

/** Reads the route's params back (the question's and Express's own). */
export function readHowSoonParams(raw: Record<string, string | string[] | undefined>): {
  plan: ExpressPlanType | null;
  target: PrintTarget | null;
} {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || null;
  const category = one(raw.category);
  const subcategory = one(raw.subcategory);
  return { plan: planTypeParam(raw.plan), target: category && subcategory ? { category, subcategory } : null };
}

export type RegularProduct = PrintTarget & {
  /** The product's name, as the date step says it. */
  name: string;
  /** No card names this plan type: GRIDGO's plotting product is used, and the client is told. */
  fallback: boolean;
};

function subcategoryName(tree: readonly ProductCategory[], target: PrintTarget): string | null {
  return findCategory([...tree], target.category)?.subcategories.find((entry) => entry.code === target.subcategory)?.name ?? null;
}

/**
 * The regular product for this order. Documents are Document printing; a plan
 * is the Specialized & prototyping card that prints that plan type (cards are
 * known by name, as `lib/planExpress.ts` reads them), else Blueprint & CAD
 * plotting, said out loud (`fallback`).
 */
export function regularProduct(plan: ExpressPlanType | null, tree: readonly ProductCategory[]): RegularProduct {
  if (!plan) {
    const target = { category: DOCS_CATEGORY_CODE, subcategory: EXPRESS_SUBCATEGORY_CODE };
    return { ...target, name: subcategoryName(tree, target) ?? DOCUMENTS_NAME, fallback: false };
  }
  const plans = findCategory([...tree], PLANS_CATEGORY_CODE);
  const card = plans?.subcategories.find((entry) => planTypeForName(entry.name) === plan);
  const category = plans?.code ?? PLANS_CATEGORY_CODE;
  if (card) return { category, subcategory: card.code, name: card.name, fallback: false };
  const fallbackName = plans?.subcategories.find((entry) => entry.code === PLANS_FALLBACK_SUBCATEGORY)?.name ?? PLANS_FALLBACK_NAME;
  return { category, subcategory: PLANS_FALLBACK_SUBCATEGORY, name: fallbackName, fallback: true };
}

/** The regular product's place in the flow, as the question and the reorder start it. */
export function regularTarget(plan: ExpressPlanType | null, tree: readonly ProductCategory[]): PrintTarget {
  const { category, subcategory } = regularProduct(plan, tree);
  return { category, subcategory };
}

/** Whether every print is a plan, of one type or several. */
export function allPlans(prints: readonly Pick<ExpressPrint, "product">[]): boolean {
  return prints.length > 0 && prints.every((print) => print.product === "plans");
}

/** One print's product: a document, or one plan type. */
function productKey(print: Pick<ExpressPrint, "product" | "planType">): string {
  return print.product === "plans" ? `plans:${print.planType}` : "documents";
}

export type ExpressCarry = {
  target: PrintTarget;
  /** The one print file, when the Express order had exactly one; else none is carried. */
  file: { fileId: string; name: string; contentType: string } | null;
  /** Said on the date step: what this order is and what happens to the files. */
  line: string;
};

export const ONE_FILE_CARRIED = "Your file is saved for this order. You will choose the print details and delivery next.";
export const FILES_NOT_CARRIED = "You will add your files again in this order.";

/**
 * What "Order the regular way" takes from an Express order (review of #564).
 *
 * The product: the plan card Express was opened from (`planTarget`) while the
 * order still prints that plan type, else the regular product for the first
 * print, said by name when it is not obvious (GRIDGO's plotting product, or
 * one product out of several). The file: only when there is exactly one, so
 * nothing is silently merged into a single line; no print choice is carried,
 * and the regular flow asks for them as it does for anyone.
 */
export function expressCarry(
  input: {
    prints: readonly Pick<ExpressPrint, "fileId" | "product" | "planType">[];
    files: readonly Pick<StoredFile, "fileId" | "originalFilename" | "detectedContentType" | "state" | "artworkCheck">[];
    planPreset: ExpressPlanType | null;
    planTarget: PrintTarget | null;
  },
  tree: readonly ProductCategory[],
): ExpressCarry {
  const first = input.prints[0];
  const plan = first?.product === "plans" ? first.planType : null;
  const fromCard = plan != null && plan === input.planPreset && input.planTarget != null;
  const product: RegularProduct = fromCard
    ? { ...input.planTarget!, name: subcategoryName(tree, input.planTarget!) ?? "", fallback: false }
    : regularProduct(plan, tree);
  const several = new Set(input.prints.map(productKey)).size > 1;

  const ready = input.files.filter((file) => file.state === "ready" && !artworkCheckFailure(file.artworkCheck));
  const one = input.prints.length === 1 && input.files.length === 1 && ready.length === 1 ? ready[0] : null;

  const notes: string[] = [];
  if (several && product.name) notes.push(`This order is for ${product.name}. Start another order for the rest.`);
  else if (product.fallback) notes.push(`Your plans will be ordered as ${product.name}.`);
  notes.push(one ? ONE_FILE_CARRIED : FILES_NOT_CARRIED);

  return {
    target: { category: product.category, subcategory: product.subcategory },
    file: one ? { fileId: one.fileId, name: one.originalFilename, contentType: one.detectedContentType } : null,
    line: notes.join(" "),
  };
}

/** The empty answers a carried Express job holds: no print choice is carried. */
export const NO_CARRIED_ANSWERS: ReorderAnswers = {
  quantity: 1,
  pricingUnit: null,
  packageQty: null,
  options: [],
  measurement: null,
  measureUnit: null,
};

/** Why "Order the regular way" waits: a send to a shop or a payment is still out, or its outcome is unknown. */
export const REGULAR_WAIT_ASK = "Your order is still being sent. Wait for it to finish before ordering another way.";
export const REGULAR_WAIT_UNCERTAIN = "GRIDGO may already have your order. Check again before ordering another way.";
/** Said after Check again when GRIDGO cannot tell yet. */
export const REGULAR_STILL_CHECKING = "GRIDGO cannot tell yet. Check again in a moment, or look in Orders.";

/**
 * Whether the Express order can be left for the regular way now (review of
 * #564): never while a send is out (it could place an order behind the
 * client's back) or while any attempt's outcome is unknown (an Ask or a
 * checkout GRIDGO may already have; `lib/expressAttempts.ts`). Null when it can.
 */
export function regularSwitchBlocked(state: {
  asking: string | null;
  askSends: Record<string, unknown>;
  checkouts: Record<string, { at: number; open: boolean }>;
}): string | null {
  const checkouts = Object.values(state.checkouts);
  if (state.asking || checkouts.some((attempt) => attempt.open)) return REGULAR_WAIT_ASK;
  if (checkouts.length > 0 || Object.keys(state.askSends).length > 0) return REGULAR_WAIT_UNCERTAIN;
  return null;
}
