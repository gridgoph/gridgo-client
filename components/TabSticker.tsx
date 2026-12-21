import { useEffect } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import type { BarTabName } from "@/constants/tabs";
import { colors } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeName } from "@/hooks/useTheme";

const ink = colors.light.actionYellowOn;
const paper = colors.light.surface;
const yellow = colors.light.actionYellow;

export function TabSticker({ name, focused, size = 32 }: { name: BarTabName; focused: boolean; size?: number }) {
  const dark = useThemeName() === "dark";
  const fill = focused ? yellow : dark ? colors.dark.textPrimary : paper;
  const shade = focused ? yellow : dark ? colors.dark.textSecondary : colors.light.outline;
  const edge = focused || dark ? ink : colors.light.textSecondary;

  return (
    <Svg width={size} height={size} viewBox="0 0 36 36" aria-hidden pointerEvents="none">
      <G fill="none" stroke={edge} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {name === "home" && (
          <>
            <Path fill={fill} d="M6.2 14v13.6q0 2.6 2.6 2.6h18.4q2.6 0 2.6-2.6V14Z" />
            <Path fill={shade} d="m3.1 16.8 12.4-11q2.4-2.1 4.9 0l5.1 4.5V6h4v7.7l3.4 3.1q1.8 1.8-.1 3.5-1.5 1.5-3.6 0L18 10.7 6.8 20.3q-2.1 1.5-3.7 0-1.8-1.7 0-3.5Z" />
            <Path fill={paper} d="M14 30v-6a4 4 0 0 1 8 0v6Z" />
          </>
        )}
        {name === "orders" && (
          <>
            <G transform="rotate(-9 18 18)">
              <Rect x={6} y={6.5} width={21} height={24} rx={3} fill={shade} />
            </G>
            <Path d="M12 4.5h12l7 7V27q0 3-3 3H12q-3 0-3-3V7.5q0-3 3-3Z" fill={fill} />
            <Path d="M24 4.5v5q0 2 2 2h5" fill={paper} />
            <Path d="M14 15h11M14 20h7M14 25h5" />
          </>
        )}
        {name === "notifications" && (
          <>
            <G transform="rotate(-12 17 18)">
              <Circle cx={17} cy={27} r={4.3} fill={paper} />
              <Path d="M15 7V5a2.5 2.5 0 0 1 5 0v2" fill={paper} />
              <Path fill={fill} d="M6.5 17.2C6.5 2.1 28 2.1 28 17.2c0 3.1 3.5 4.8 3.5 7.2q0 2.2-3 2.2H6q-3 0-3-2.2c0-2.4 3.5-4.1 3.5-7.2Z" />
              <Path d="M11 16q.5-3.3 3-4" stroke={paper} strokeWidth={2.7} />
            </G>
          </>
        )}
        {name === "account" && (
          <>
            <Path d="M5 30q0-9 13-9t13 9Z" fill={shade} />
            <Path d="M8 15a10 10 0 0 0 20 0v-4H8Z" fill={paper} />
            <Path d="M7 12Q7 3.2 17.8 3.2T28.5 12Z" fill={fill} />
            <Path d="M6 12h26" />
            <Path d="M15 16v1m7-1v1m-6 3q2.5 2 5 0" strokeWidth={1.9} />
          </>
        )}
      </G>
    </Svg>
  );
}

export function FoldedPaperButton({ expanded }: { expanded: boolean }) {
  const reduced = useReducedMotion();
  const rotation = useSharedValue(0);
  useEffect(() => {
    const angle = expanded ? 45 : 0;
    rotation.set(reduced ? angle : withTiming(angle, { duration: 180 }));
  }, [expanded, reduced, rotation]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));

  return (
    <>
      <Svg width="100%" height="100%" viewBox="0 0 68 68" aria-hidden pointerEvents="none">
        <G stroke={ink} strokeWidth={2.6} strokeLinejoin="round">
          <Rect x={10} y={9} width={50} height={51} rx={12} fill={paper} transform="rotate(9 35 34)" />
          <G transform="rotate(-7 32 33)">
            <Path d="M17 5h29q12 0 12 12v24L42 58H17Q5 58 5 46V17Q5 5 17 5Z" fill={yellow} />
            <Path d="M42 58v-8q0-9 9-9h7Z" fill={paper} />
          </G>
        </G>
      </Svg>
      {/* Keep the cross centred on the front sheet, clear of the fold. */}
      <Animated.View className="absolute -left-0.5 -top-1 h-full w-full" pointerEvents="none" aria-hidden style={turn}>
        <Svg width="100%" height="100%" viewBox="0 0 68 68">
          <Path d="M34 23v22M23 34h22" stroke={ink} strokeWidth={4.7} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </>
  );
}
