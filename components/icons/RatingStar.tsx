import Svg, { Path } from "react-native-svg";

import { colors as palette } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";

/** Rounded paper star with a dark cut line and a small glint on the yellow print. */
export function RatingStar({ filled, size = 34 }: { filled: boolean; size?: number }) {
  const colors = useThemeColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" aria-hidden pointerEvents="none">
      <Path
        d="M17.15 5.1q2.85-5.4 5.7 0l4.2 8 8.2 1.35q5.2.88 1.38 4.98l-6.2 6.18 1.22 8.42q.78 5.14-3.82 2.75L20 32.8l-7.83 3.98q-4.6 2.39-3.82-2.75l1.22-8.42-6.2-6.18q-3.82-4.1 1.38-4.98l8.2-1.35Z"
        fill={filled ? colors.actionYellow : "none"}
        stroke={filled ? colors.actionYellowOn : colors.textSecondary}
        strokeWidth={filled ? 2.4 : 2}
        strokeLinejoin="round"
      />
      {filled ? <Path d="M15.25 17.8 17 17.5l3.5-6.9" stroke={palette.light.surface} strokeWidth={2.6} strokeLinecap="round" fill="none" /> : null}
    </Svg>
  );
}
