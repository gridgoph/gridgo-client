import Svg, { Path } from "react-native-svg";
import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";

export function ShopScanIcon({ size = 30, camera = false, empty = false }: { size?: number; camera?: boolean; empty?: boolean }) {
  const theme = useThemeColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" aria-hidden pointerEvents="none">
      <Path d="M2 10V5Q2 2 5 2H10 M30 2H35Q38 2 38 5V10 M38 30V35Q38 38 35 38H30 M10 38H5Q2 38 2 35V30"
        stroke={camera ? colors.dark.actionYellow : theme.textPrimary} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      {!empty && <Path d="M9 9h8v8H9zM23 9h8v8h-8zM9 23h8v8H9zM23 23h3v3h-3zM28 23h3v3h-3zM23 28h3v3h-3zM28 28h3v3h-3z"
        fill={camera ? colors.light.surface : theme.previewGo} />}
    </Svg>
  );
}
