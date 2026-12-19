import { CATEGORY_CIRCLE, categoryCircleSize } from "@/components/HomeCategoryCircles";

/** Five circles share the page width, less the page padding on each side. */
function gapBetween(windowWidth: number): number {
  return (windowWidth - 32) / 5 - categoryCircleSize(windowWidth);
}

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
