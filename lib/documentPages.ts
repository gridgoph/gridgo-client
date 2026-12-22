import type { DocumentPages } from "@/lib/api";

/** Examples must fit the uploaded file, even when it has only two pages. */
export function pageExample(total: number): string {
  if (total < 2) return "1";
  if (total === 2) return "1-2";
  if (total === 3) return "1, 3";
  return `1-2, ${Math.min(7, total)}`;
}

/** Validate a draft without expanding large ranges into individual pages. */
export function pageRangeError(text: string, total: number): string | null {
  if (!text.trim()) return null;
  if (text.length > 1000) return "Use a shorter page range.";
  for (const part of text.split(",")) {
    const match = /^\s*([1-9]\d*)\s*(?:-\s*([1-9]\d*)\s*)?$/.exec(part);
    if (!match) return `Use page numbers or ranges, for example ${pageExample(total)}.`;
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (!Number.isSafeInteger(last) || first > total || last > total) return `Choose pages from 1 to ${total}.`;
    if (first > last) return `Put the smaller page first, like ${last}-${first}.`;
  }
  return null;
}

export function documentPagesSummary(pages: DocumentPages): string {
  if (pages.total === 1 && pages.printed === 1) return "1 page per copy";
  return `${pages.range ? `Pages ${pages.range}` : `All ${pages.total} pages`} · ${pages.printed} per copy`;
}

/** A typed page total for a Word file that did not say: a whole number from 1. */
export function pageTotalError(text: string): string | null {
  const value = text.trim();
  if (!value) return "Enter how many pages the file has.";
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    return "Enter the number of pages as a whole number, for example 12.";
  }
  return null;
}
