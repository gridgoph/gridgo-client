import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import type { HowSoonAnswer } from "@/lib/howSoon";

const paper = colors.light.surface;
const ink = colors.light.actionYellowOn;
const yellow = colors.light.actionYellow;

export function PrintTimingArt() {
  const { textPrimary } = useThemeColors();

  return (
    <Svg width="100%" height="100%" viewBox="0 0 256 184" pointerEvents="none" aria-hidden>
      <G stroke={ink} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" fill={paper}>
        {/* Loose ink marks and registration stars around the print. */}
        <Path d="M25 61l-12-2m18-9L16 38m26 3-5-12m142 8 7-13m3 23 15-8" stroke={textPrimary} />
        <Path
          d="M217 53q2 13 14 15-12 2-14 15-2-13-14-15 12-2 14-15ZM23 121q2 11 12 12-10 2-12 13-2-11-12-13 10-1 12-12Z"
          fill={yellow}
          stroke="none"
        />
        <Path d="M59 73V22q0-7 7-7h71l24 24v34Z" />
        <Path d="M137 15v18q0 6 6 6h18" fill={yellow} />
        <Path d="M76 32h38M76 44h23" />
        <Rect x={37} y={58} width={146} height={78} rx={19} fill={yellow} />
        <Circle cx={55} cy={74} r={4} strokeWidth={2.5} />
        <Path d="M93 81v5m34-5v5m-25 3c3 8 13 8 16 0" strokeWidth={4.5} fill="none" />
        <Rect x={53} y={108} width={114} height={12} rx={6} fill={ink} />
        <Path d="M68 114h84l-8 37q-3 14-16 14H46q12-4 15-18Z" />
        <Path d="M80 130h51m-54 14h32" />
        {/* Clock in front of the paper tray. */}
        <Circle cx={188} cy={131} r={42} fill={yellow} />
        <Circle cx={188} cy={131} r={33} strokeWidth={3} />
        <Path d="M188 104v4m27 23h-4m-23 27v-4m-27-23h4" strokeWidth={3} />
        <Path d="m176 121 12 10 15-16" strokeWidth={4.5} fill="none" />
        <Circle cx={188} cy={131} r={2.5} fill={ink} />
      </G>
    </Svg>
  );
}

export function PrintTimingIcon({ answer, size = 44 }: { answer: HowSoonAnswer; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden pointerEvents="none">
      <G stroke={ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill={paper}>
        {answer === "soon" ? (
          <>
            <Path d="M4 18h9M2 25h6m-2 7h9" />
            <Path d="M30 4 13 24q-2 3 1 3h9l-3 14q0 4 3 1l19-22q2-3-1-3H30l3-12q0-4-3-1Z" />
          </>
        ) : (
          <G transform="rotate(-6 24 24)">
            <Rect x={5} y={9} width={38} height={33} rx={6} />
            <Path d="M5 20v-5q0-6 6-6h26q6 0 6 6v5Z" fill={yellow} />
            <Path d="M15 5v8m18-8v8m-16 17 5 5 9-10" strokeWidth={3.2} fill="none" />
          </G>
        )}
      </G>
    </Svg>
  );
}
