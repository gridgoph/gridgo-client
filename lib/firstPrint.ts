/**
 * "What do you want to print first?", in the app's own categories.
 *
 * The answer never leaves the phone. It picks the drawing that travels through
 * the onboarding story, the words on the last page and the category its button
 * opens. A category the API adds later still works: it gets the sticker drawing
 * and its own name.
 */
import { categoryCircleName } from "@/lib/categoryLook";
import type { Priority } from "@/lib/priorities";
import { canonicalCategoryCode, type ProductCategory } from "@/lib/productCategories";

export type PrintKind = "sticker" | "tarp" | "document" | "shirt" | "award" | "box";

const LOOK: Record<string, { kind: PrintKind; examples: string; noun: string }> = {
  document_publication: { kind: "document", examples: "Files, theses", noun: "documents" },
  marketing_collateral: { kind: "tarp", examples: "Tarps, stickers", noun: "marketing prints" },
  corporate_event_merch: { kind: "shirt", examples: "Shirts, mugs", noun: "merch" },
  recognition_awards_signage: { kind: "award", examples: "Medals, signs", noun: "awards" },
  specialized_prototyping: { kind: "box", examples: "Models, boxes", noun: "prototype" },
};

export type FirstPrintChoice = {
  code: string;
  /** The word under the same category on Home, so the answer is found again there. */
  name: string;
  examples: string | null;
  noun: string;
  kind: PrintKind;
};

export function firstPrintChoices(categories: readonly ProductCategory[]): FirstPrintChoice[] {
  const choices = categories.map((category) => {
    const look = LOOK[canonicalCategoryCode(category.code)];
    return {
      code: category.code,
      name: categoryCircleName(category),
      examples: look?.examples ?? null,
      noun: look?.noun ?? "print",
      kind: look?.kind ?? "sticker",
    };
  });
  // Documents are the quickest first print, so they lead.
  return [...choices.filter((c) => c.kind === "document"), ...choices.filter((c) => c.kind !== "document")].slice(0, 6);
}

const FIRST: Record<Priority, string> = {
  quality: "quality first",
  speed: "soonest first",
  cost: "lowest cost first",
  distance: "nearest first",
};

/** The last page's heading, made from both answers: "Merch, quality first". */
export function printPlanTitle(choice: Pick<FirstPrintChoice, "noun"> | null, top: Priority | undefined): string {
  const noun = choice?.noun ?? "Your first print";
  const subject = noun.charAt(0).toUpperCase() + noun.slice(1);
  return top ? `${subject}, ${FIRST[top]}` : subject;
}

export function printPlanAction(choice: Pick<FirstPrintChoice, "name"> | null): string {
  return choice ? `Start with ${choice.name}` : "Start my first print";
}
