import { artworkRefusalOf } from "@/lib/checkout";
import { documentPagesSummary, pageExample, pageRangeError } from "@/lib/documentPages";
import { productionSpecRows } from "@/lib/productionSpecs";
import type { ProductionItem } from "@/lib/api";

test("validates page ranges and allows blank to select all pages", () => {
  for (const range of ["", "1", "1-4, 7", "1-4, 3-6", " 2, 2 "]) expect(pageRangeError(range, 10)).toBeNull();
  for (const range of ["0", "11", "2-1", "-1", "1.5", "1,,2", "1-", "1-11"]) expect(pageRangeError(range, 10)).toBeTruthy();
});

test("summaries and production specs keep actual page numbers distinct from the count", () => {
  const documentPages = { total: 30, range: "1-4, 8", printed: 5 };
  expect(documentPagesSummary(documentPages)).toBe("Pages 1-4, 8 · 5 per copy");
  expect(documentPagesSummary({ total: 1, range: null, printed: 1 })).toBe("1 page per copy");
  expect(documentPagesSummary({ total: 30, range: null, printed: 30 })).toBe("All 30 pages · 30 per copy");
  const item = { quantity: 2, measurement: { pages: 5 }, documentPages } as ProductionItem;
  expect(productionSpecRows(item)).toEqual(expect.arrayContaining([
    { label: "File pages", value: "30" }, { label: "Pages to print", value: "1-4, 8" }, { label: "Pages per copy", value: "5" },
  ]));
});

test("missing page counts send checkout back to artwork", () => {
  expect(artworkRefusalOf({ error: "document_page_count_required", lineId: "line1" }))
    .toEqual(expect.objectContaining({ lineId: "line1", message: expect.stringContaining("readable page count") }));
});

test("the suggested entry always works for the currently uploaded file", () => {
  for (const total of [1, 2, 3, 4, 7, 50]) {
    expect(pageRangeError(pageExample(total), total)).toBeNull();
    expect(pageRangeError("1-", total)).toContain(pageExample(total));
  }
  expect(pageRangeError("1-9", 3)).toBe("Choose pages from 1 to 3.");
  expect(pageRangeError("3-2", 3)).toContain("2-3");
});
