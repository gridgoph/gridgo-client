import { PrintSticker } from "@/components/PrintSticker";
import { useEffect } from "react";
import { View } from "react-native";
import { Pressable } from "@/components/Pressable";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeName } from "@/hooks/useTheme";
import { useSession } from "@/store/session";
import { useThemeStore } from "@/store/theme";

/** One half of the switch: a 44x44 button, so the knob travels one width. */
const HALF = 44;
/** The knob sliding from sun to moon. */
const KNOB_MS = 240;

/** Two 44pt radio buttons with a smaller sliding selection behind the artwork. */
export function ThemeSwitch() {
  const theme = useThemeName();
  const reduced = useReducedMotion();
  const choose = useThemeStore((s) => s.choose);
  const userId = useSession((s) => s.user?.id ?? null);

  const x = useSharedValue(theme === "dark" ? HALF : 0);
  useEffect(() => {
    const to = theme === "dark" ? HALF : 0;
    x.set(reduced ? to : withTiming(to, { duration: KNOB_MS, easing: Easing.out(Easing.cubic) }));
  }, [theme, reduced, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Theme"
      className="relative flex-row items-center"
    >
      <View pointerEvents="none" className="absolute inset-x-0 inset-y-1 rounded-pill bg-surface-variant" />
      <Animated.View testID="theme-knob" pointerEvents="none" style={[{ position: "absolute", left: 3, top: 7 }, knob]}>
        <View className="h-[30px] w-[38px] rounded-pill bg-surface-high border border-outline" />
      </Animated.View>
      <Half icon="light" label="Light theme" selected={theme === "light"} onPress={() => void choose("light", userId)} />
      <Half icon="dark" label="Dark theme" selected={theme === "dark"} onPress={() => void choose("dark", userId)} />
    </View>
  );
}

function Half({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: "light" | "dark";
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      className="h-11 w-11 items-center justify-center rounded-pill"
      style={({ pressed }) => (pressed && !selected ? { opacity: 0.6 } : undefined)}
    >
      <PrintSticker name={icon} size={24} muted={!selected} />
    </Pressable>
  );
}
