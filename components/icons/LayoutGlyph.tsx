import Svg, { Line, Rect } from "react-native-svg";

import { useThemeColors } from "@/hooks/useTheme";
import type { KnownLayout } from "@/lib/printLayout";

/**
 * The placement in miniature: the paper and the page on it. Fit fills
 * the paper; the two actual-size layouts keep a smaller page in the middle or
 * at the top-left corner.
 */
export function LayoutGlyph({ layout, selected }: { layout: KnownLayout; selected: boolean }) {
  const colors = useThemeColors();
  const ink = selected ? colors.textPrimary : colors.textMuted;
  const page =
    layout === "fit_to_paper"
      ? { x: 3, y: 3, width: 18, height: 26 }
      : layout === "actual_size_centered"
        ? { x: 6, y: 9, width: 12, height: 14 }
        : { x: 1.5, y: 1.5, width: 12, height: 14 };
  return (
    <Svg width={24} height={32} viewBox="0 0 24 32" aria-hidden>
      <Rect x={0.75} y={0.75} width={22.5} height={30.5} rx={1.5} fill={colors.surface} stroke={ink} strokeWidth={1.5} />
      <Rect {...page} rx={0.5} fill={ink} opacity={selected ? 0.85 : 0.45} />
    </Svg>
  );
}

export function CutoffGlyph() {
  const colors = useThemeColors();
  return (
    <Svg width={14} height={10} viewBox="0 0 14 10" aria-hidden>
      <Rect x={0.5} y={0.5} width={13} height={9} fill="none" stroke={colors.warning} strokeDasharray="3 2" />
      <Line x1={3} y1={9} x2={9} y2={1} stroke={colors.warning} strokeWidth={1.5} />
    </Svg>
  );
}
