/**
 * First-frame pager height so the copy sits under the picture before onLayout.
 *
 * A few pixels off is invisible; height 0 is the jump from the header to
 * the footer.
 */

export const ONBOARDING_CHROME_HEADER = 60;
export const ONBOARDING_CHROME_FOOTER = 60;

export function estimatePagerHeight(
  windowHeight: number,
  insetTop: number,
  insetBottom: number,
): number {
  if (!Number.isFinite(windowHeight) || windowHeight <= 0) return 0;
  const top = Number.isFinite(insetTop) ? Math.max(0, insetTop) : 0;
  const bottom = Number.isFinite(insetBottom) ? Math.max(0, insetBottom) : 0;
  return Math.max(
    0,
    Math.round(
      windowHeight - top - bottom - ONBOARDING_CHROME_HEADER - ONBOARDING_CHROME_FOOTER,
    ),
  );
}

/**
 * The page a released swipe settles on. A flick counts as much as a long drag,
 * and one swipe turns one page.
 */
export function settlePage(index: number, dx: number, velocityX: number, width: number, furthest: number): number {
  "worklet";
  const travelled = -(dx + velocityX * 0.12) / Math.max(width, 1);
  const turn = travelled > 0.3 ? 1 : travelled < -0.3 ? -1 : 0;
  return Math.max(0, Math.min(furthest, index + turn));
}

/**
 * The scene takes every point its words leave. When very large text needs most
 * of the page the scene keeps a third and the page scrolls.
 */
export function sceneHeight(pagerHeight: number, textHeight: number, width: number): number {
  return Math.round(Math.max(120, pagerHeight * 0.34, Math.min(pagerHeight - textHeight, width * 1.4)));
}
