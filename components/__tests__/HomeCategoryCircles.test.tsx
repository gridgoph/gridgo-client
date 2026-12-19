import { render, screen } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import {
  CATEGORY_CIRCLE,
  HomeCategoryCircles,
  categoryCircleSize,
  categoryCirclesWrap,
} from "@/components/HomeCategoryCircles";
import type { ProductCategory } from "@/lib/productCategories";

const SAMPLE_CATEGORIES: ProductCategory[] = [
  { code: "marketing_collateral", name: "Marketing & promotional collateral", bestFor: "", subcategories: [] },
  { code: "corporate_event_merch", name: "Corporate & event merch", bestFor: "", subcategories: [] },
  { code: "recognition_awards_signage", name: "Recognition, awards & signage", bestFor: "", subcategories: [] },
  { code: "specialized_prototyping", name: "Specialized prototyping", bestFor: "", subcategories: [] },
  { code: "document_publication", name: "Document & publication", bestFor: "", subcategories: [] },
];

/** Five circles share the page width, less the page padding on each side. */
function gapBetween(windowWidth: number): number {
  return (windowWidth - 32) / 5 - categoryCircleSize(windowWidth);
}

afterEach(() => {
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
});

it("keeps the circles at full size on an ordinary phone", () => {
  expect(categoryCircleSize(360)).toBe(CATEGORY_CIRCLE);
  expect(categoryCircleSize(390)).toBe(CATEGORY_CIRCLE);
  expect(categoryCircleSize(430)).toBe(CATEGORY_CIRCLE);
  expect(categoryCircleSize(1024)).toBe(CATEGORY_CIRCLE);
});

it("shrinks them on a narrow phone so they no longer touch, and never under the touch floor", () => {
  expect(categoryCircleSize(320)).toBe(49);
  expect(gapBetween(320)).toBeGreaterThanOrEqual(8);
  expect(categoryCircleSize(280)).toBe(44);
  expect(categoryCircleSize(200)).toBe(44);
});

it("keeps one row at normal text sizes and wraps into a 3 + 2 grid past 1.25x", () => {
  expect(categoryCirclesWrap(1.0)).toBe(false);
  expect(categoryCirclesWrap(1.15)).toBe(false);
  expect(categoryCirclesWrap(1.25)).toBe(false);
  expect(categoryCirclesWrap(1.35)).toBe(true);
  expect(categoryCirclesWrap(2.0)).toBe(true);
});

it.each([1.0, 1.35, 2.0] as const)(
  "keeps all five category labels readable with a scale cap at %sx",
  async (fontScale) => {
    Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale } });
    await render(<HomeCategoryCircles categories={SAMPLE_CATEGORIES} onPress={jest.fn()} expressBadge />);

    const row = screen.getByTestId("home-category-circles");
    if (fontScale > 1.25) {
      expect(row.props.className).toContain("flex-wrap");
    } else {
      expect(row.props.className).not.toContain("flex-wrap");
    }

    for (const label of ["Marketing", "Merch", "Awards", "Prototype", "Docs"]) {
      const node = screen.getByText(label);
      expect(node.props.numberOfLines).toBe(1);
      expect(node.props.adjustsFontSizeToFit).toBe(true);
      expect(node.props.maxFontSizeMultiplier).toBe(fontScale > 1.25 ? 1.5 : 1.25);
    }
  },
);
