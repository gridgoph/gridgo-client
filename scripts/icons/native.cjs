// Build-only adapters for the small set of native primitives used by the icons.
// No screens or Expo runtime are loaded by the catalog.
const { createElement: h, Children } = require("react");

let theme = "light";
exports.setTheme = value => { theme = value; };
exports.useThemeName = () => theme;
exports.useThemeColors = () => require("@/constants/theme").colors[theme];
exports.fontFamily = {};
exports.useReducedMotion = () => true;
exports.useSharedValue = value => ({ get: () => value });
exports.useAnimatedStyle = fn => fn();

// The pixel star and Express layout glyphs are composed of rectangular Views.
exports.View = function View({ style, children, className }) {
  // The receipt uses a 3 × 3 grid of 8pt dots with a 4pt gap.
  if (className === "gap-1") {
    return h("svg", { viewBox: "0 0 32 32" }, Children.toArray(children).flatMap((row, y) =>
      Children.toArray(row.props.children).map((dot, x) => h("circle", {
        key: 3 * y + x, cx: 4 + x * 12, cy: 4 + y * 12, r: 4, fill: dot.props.style.backgroundColor,
      }))));
  }
  if (!style?.width) return children;
  const { width, height, borderWidth: border = 0, borderColor, borderRadius, backgroundColor, gap = 0 } = style;
  const items = Children.toArray(children);
  const inset = border + (style.padding ?? 0);
  const row = items[0]?.props.style.height + gap;
  const top = (height - items.length * row + gap) / 2;
  return h("svg", { width, height, viewBox: `0 0 ${width} ${height}` },
    border > 0 && h("rect", {
      x: border / 2, y: border / 2, width: width - border, height: height - border,
      rx: borderRadius, fill: backgroundColor || "none", stroke: borderColor, strokeWidth: border,
    }),
    items.map(({ props: { style: s } }, i) => h("rect", {
      key: i, x: (s.left ?? 0) + inset, y: s.top == null ? top + i * row : s.top + inset,
      width: typeof s.width === "number" ? s.width : parseFloat(s.width) / 100 * (width - inset * 2),
      height: s.height, rx: s.borderRadius, opacity: s.opacity, fill: s.backgroundColor,
    })));
};
