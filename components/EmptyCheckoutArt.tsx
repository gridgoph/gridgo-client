import Svg, { G, Path } from "react-native-svg";

import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";

const ink = colors.light.actionYellowOn;
const paper = colors.light.surface;
const yellow = colors.light.actionYellow;

export function EmptyCheckoutArt() {
  const { textPrimary } = useThemeColors();

  return (
    <Svg width="100%" height="100%" viewBox="0 0 260 210" pointerEvents="none" aria-hidden>
      <G strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" stroke={ink} fill="none">
        {/* The sheet's flight path loops behind the bag. */}
        <Path
          d="M66 126C2 137 14 39 48 55C73 67 44 95 36 62C28 30 92 3 162 48"
          stroke={textPrimary}
          strokeWidth={2.5}
          strokeDasharray="6 8"
        />
        <G transform="rotate(-6 120 132)">
          <Path d="M60 91Q61 84 68 84H174Q181 84 182 91L192 178Q193 188 183 188H58Q48 188 49 178Z" fill={yellow} />
          <Path d="M94 99V79a27 27 0 0 1 54 0v20" strokeWidth={12} />
          <Path d="M94 99V79a27 27 0 0 1 54 0v20" strokeWidth={5} stroke={paper} />
          <Path d="M98 129v7m46-7v7m-34 3c4 11 18 11 22 0" strokeWidth={5} />
        </G>
        <Path d="m159 36 77-24-28 70-15-24-16 11 2-21Z" fill={paper} />
        <Path d="m179 48 57-36-43 46-16 11Z" fill={yellow} />
        <Path d="m193 58-14-10" />
        <Path
          fill={yellow}
          stroke="none"
          d="M223 109q2 15 16 17-14 2-16 17-2-15-16-17 14-2 16-17ZM26 145q2 10 11 12-9 2-11 12-2-10-11-12 9-2 11-12Z"
        />
      </G>
    </Svg>
  );
}
