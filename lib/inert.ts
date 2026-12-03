/**
 * Takes a view out of keyboard focus and the accessibility tree on web.
 *
 * `accessibilityElementsHidden` and `pointerEvents="none"` cover phones, but
 * react-native-web still lets Tab reach a link or button drawn inside a view
 * that is only there to be measured. The browser's `inert` closes it to
 * focus, clicks and assistive technology at once. On native the node is not
 * an element and nothing is done.
 */
export function makeInert(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const element = node as { setAttribute?: (name: string, value: string) => void; inert?: boolean };
  if (typeof element.setAttribute !== "function") return;
  element.inert = true;
  element.setAttribute("inert", "");
  element.setAttribute("aria-hidden", "true");
}
