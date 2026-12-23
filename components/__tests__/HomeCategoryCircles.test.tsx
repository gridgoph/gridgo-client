import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import { HomeCategoryCircles, categoryRowWraps } from "@/components/HomeCategoryCircles";
import type { ProductCategory } from "@/lib/productCategories";

const SAMPLE_CATEGORIES: ProductCategory[] = [
  { code: "marketing_collateral", name: "Marketing & promotional collateral", bestFor: "", subcategories: [] },
  { code: "corporate_event_merch", name: "Corporate & event merch", bestFor: "", subcategories: [] },
  { code: "recognition_awards_signage", name: "Recognition, awards & signage", bestFor: "", subcategories: [] },
  { code: "specialized_prototyping", name: "Specialized prototyping", bestFor: "", subcategories: [] },
  { code: "document_publication", name: "Document & publication", bestFor: "", subcategories: [] },
];

afterEach(() => {
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
});

it.each([
  [320, 1, false],
  [360, 1.35, false],
  [390, 1.35, false],
  [320, 1.35, true],
  [360, 2, true],
  [430, 2, false],
] as const)("fits the labels at %spt and %sx text", async (width, fontScale, wrap) => {
  Dimensions.set({ window: { width, height: 844, scale: 2, fontScale } });
  await render(<HomeCategoryCircles categories={SAMPLE_CATEGORIES} onPress={jest.fn()} expressBadge />);

  expect(categoryRowWraps(width, fontScale)).toBe(wrap);
  expect(screen.getByTestId("home-category-circles").props.className.includes("flex-wrap")).toBe(wrap);
  for (const label of ["Marketing", "Merch", "Awards", "Prototype", "Docs"]) {
    const node = screen.getByText(label);
    expect(node.props.numberOfLines).toBe(1);
    expect(node.props.adjustsFontSizeToFit).toBe(true);
    expect(node.props.maxFontSizeMultiplier).toBe(1.5);
  }
});

it("keeps a single accessible target per category, including the Docs bolt", async () => {
  const onPress = jest.fn();
  await render(<HomeCategoryCircles categories={SAMPLE_CATEGORIES} onPress={onPress} expressBadge />);
  expect(screen.getAllByRole("button")).toHaveLength(5);
  for (const category of SAMPLE_CATEGORIES) {
    const name = category.code === "document_publication" ? category.name + ", with Express" : category.name;
    await fireEvent.press(screen.getByRole("button", { name }));
    expect(onPress).toHaveBeenLastCalledWith(category);
  }
});

it("keeps the catalogue name for unfamiliar categories and hides the optional badge", async () => {
  const other = { ...SAMPLE_CATEGORIES[0], code: "engraving", name: "Engraving" };
  await render(<HomeCategoryCircles categories={[other, SAMPLE_CATEGORIES[4]]} onPress={jest.fn()} />);
  expect(screen.getByText("Engraving")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Document & publication" })).toBeTruthy();
  expect(screen.queryByTestId("express-badge", { includeHiddenElements: true })).toBeNull();
});
