import type { ProductionItem } from "@/lib/api";
import { orderProductionItems, productionSpecRows } from "@/lib/productionSpecs";
const item: ProductionItem = { id: "line1", itemName: "Banner", quantity: 2, pricingUnit: "per_sqft", packageQty: null, measurement: { widthMilli: 2500, heightMilli: 4000, unit: "ft" }, structuredSpec: { material: "mesh_banner", finish: "hem_grommet", priceMinor: 20000 }, options: [{ groupName: "Print sides", label: "Both sides" }], artworkFileId: "file1", mockupFileId: null };
it("shows quantity, all measured dimensions, readable spec and selected options without money", () => {
  const rows = productionSpecRows(item);
  expect(rows).toEqual(expect.arrayContaining([{ label: "Width", value: "2.5 ft" }, { label: "Height", value: "4 ft" }, { label: "Material", value: "mesh banner" }, { label: "Print sides", value: "Both sides" }]));
  expect(JSON.stringify(rows)).not.toContain("20000");
});
it("does not infer millimetres from thousandths when old data has no unit", () => expect(productionSpecRows({ ...item, measurement: { widthMilli: 2500 } })).toContainEqual({ label: "Width", value: "2.5 (unit not recorded)" }));
it("preserves every item instead of flattening a multi-item job into its first line", () => {
  const order = { id: "order1", title: "Job", quantity: 3, size: "", material: "", productionItems: [item, { ...item, id: "line2" }] };
  expect(orderProductionItems(order).map((line) => line.id)).toEqual(["line1", "line2"]);
});
it("retains readable summary specs for legacy orders", () => {
  const items = orderProductionItems({ id: "old", title: "Legacy print", quantity: 5, size: "A4", material: "paper", finish: "matte" });
  expect(productionSpecRows(items[0])).toContainEqual({ label: "Size", value: "A4" });
});
it("shows the layout agreed at checkout, and nothing for a product without one", () => {
  expect(productionSpecRows({ ...item, printLayout: "actual_size_centered" })).toContainEqual({ label: "Layout", value: "Actual size, centred" });
  expect(productionSpecRows({ ...item, printLayout: null }).map((row) => row.label)).not.toContain("Layout");
});

it("keeps equivalent shop options once, preserves distinct values and skips empty finish fields", () => {
  const rows = productionSpecRows({
    ...item, pricingUnit: "per_package", packageQty: 100,
    structuredSpec: { size: "A4", material: "Bond 80gsm", finish: "", weight: 0, folded: false, back: "A4" },
    options: [{ groupName: "Paper size", label: "A4" }, { groupName: "Paper", label: "80gsm bond" }],
  }, (v) => v || "—");
  expect(rows).toEqual(expect.arrayContaining([
    { label: "Quantity", value: "2 packs of 100" },
    { label: "Paper size", value: "A4" }, { label: "Paper", value: "80gsm bond" },
    { label: "Back", value: "A4" }, { label: "Weight", value: "0" }, { label: "Folded", value: "No" },
  ]));
  expect(rows.filter((row) => ["Material", "Size", "Finish", "Unit", "Pack size"].includes(row.label))).toHaveLength(0);
  const other = productionSpecRows({ ...item, structuredSpec: { size: "A4" }, options: [{ groupName: "Paper size", label: "A3" }] });
  expect(other).toContainEqual({ label: "Size", value: "A4" });
  expect(other).toContainEqual({ label: "Paper size", value: "A3" });
});

it("preserves Express per-page colour choices and translates stored paper and side codes", () => {
  const rows = productionSpecRows({
    ...item, structuredSpec: { size: "short", colourMode: "colour", sides: "one" },
  }, undefined, {
    fileId: "file1", copies: 1, pages: null, paper: "short", printVersion: 2, productType: "documents",
    colour: "colour", colourMode: "choose", colourPages: "3", sides: "one", acceptedWarnings: [], note: "", layout: "fit_to_paper",
  });
  expect(rows).toEqual(expect.arrayContaining([
    { label: "Size", value: "Short" },
    { label: "Colour Mode", value: "Colour on page 3" },
    { label: "Sides", value: "Single-sided" },
  ]));
});
