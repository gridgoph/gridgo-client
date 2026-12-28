import { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import Animated, {
  useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { gold, ink, paper, PrintArt } from "./art";
import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import type { FirstPrintChoice } from "@/lib/firstPrint";

type Props = {
  choices: readonly FirstPrintChoice[];
  selected: string | null;
  columns: 2 | 3;
  /** The dot's diameter. */
  size: number;
  /** The pager: 0 on this page. The picked print leaves with the scene, the rest stay behind. */
  position: SharedValue<number>;
  disabled: boolean;
  /** Changes when the tiles may have moved: a scroll, or a new list. */
  moved: number;
  onChoose: (choice: FirstPrintChoice) => void;
  /** The picked dot's place on screen, whenever it may have moved. */
  onPlace: (x: number, y: number, size: number) => void;
};

export function PrintPicker({ choices, selected, columns, ...rest }: Props) {
  return (
    <View className="flex-row flex-wrap justify-center gap-y-3" accessibilityRole="radiogroup" accessibilityLabel="What to print first">
      {choices.map((choice, index) => (
        <View key={choice.code} style={{ width: columns === 2 ? "50%" : "33.333%" }} className="items-center">
          <Tile choice={choice} index={index} selected={choice.code === selected} {...rest} />
        </View>
      ))}
    </View>
  );
}

const TILTS = [-6, 5, 4, -5, 6, -4];

function Tile({ choice, index, selected, size, position, disabled, moved, onChoose, onPlace }: Omit<Props, "choices" | "selected" | "columns"> & {
  choice: FirstPrintChoice; index: number; selected: boolean;
}) {
  const colors = useThemeColors();
  const reduced = useReducedMotion();
  const dot = useRef<View>(null);
  const lit = useSharedValue(selected ? 1 : 0);
  const pop = useSharedValue(1);
  const tilt = TILTS[index % TILTS.length];

  useEffect(() => {
    if (reduced) {
      lit.set(selected ? 1 : 0);
      return;
    }
    lit.set(selected ? withSpring(1, { damping: 13, stiffness: 190 }) : withTiming(0, { duration: 180 }));
    if (selected) pop.set(withSequence(withTiming(0.86, { duration: 80 }), withSpring(1, { damping: 7, stiffness: 210 })));
  }, [selected, reduced, lit, pop]);

  function place() {
    dot.current?.measureInWindow((x, y, width) => {
      if (width > 0) onPlace(x + width / 2, y + width / 2, width);
    });
  }

  // A remembered answer arrives after the tiles do, and a scroll moves them.
  const placeNow = useRef(place);
  useEffect(() => { placeNow.current = place; });
  useEffect(() => { if (selected) placeNow.current(); }, [selected, moved]);

  const light = useAnimatedStyle(() => ({ transform: [{ scale: lit.get() }] }));
  const print = useAnimatedStyle(() => ({
    transform: [
      { translateY: -lit.get() * size * 0.04 },
      { rotate: `${tilt * (1 - lit.get())}deg` },
      { scale: (0.76 + lit.get() * 0.18) * pop.get() },
    ],
  }));
  // The scene draws the picked print as soon as the page moves, exactly here.
  const handover = useAnimatedStyle(() => {
    const away = Math.max(0, position.get());
    if (selected) return { opacity: away > 0 ? 0 : 1, transform: [] };
    // The others drop off the page, each at its own moment.
    const fall = Math.max(0, away - (index % 3) * 0.05);
    return { opacity: 1, transform: [{ translateY: fall * fall * size * 7 }, { rotate: `${fall * tilt * 14}deg` }] };
  });

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={choice.examples ? `${choice.name}. ${choice.examples}` : choice.name}
      accessibilityState={{ checked: selected, disabled }}
      aria-checked={selected}
      disabled={disabled}
      onPress={() => onChoose(choice)}
      className="items-center gap-1 px-1 active:opacity-80"
    >
      <Animated.View style={handover}>
        <View ref={dot} onLayout={() => { if (selected) place(); }} collapsable={false}
          style={{ width: size, height: size, borderRadius: size, backgroundColor: colors.surfaceVariant }}>
          <Animated.View style={[{ position: "absolute", inset: 0, borderRadius: size, backgroundColor: gold }, light]} />
          <Animated.View style={[{ position: "absolute", inset: 0 }, print]}><PrintArt kind={choice.kind} /></Animated.View>
          <Animated.View style={[{
            position: "absolute", right: size * 0.02, top: size * 0.02, width: 28, height: 28, borderRadius: 14,
            borderWidth: 2, borderColor: paper, backgroundColor: ink, alignItems: "center", justifyContent: "center",
          }, light]}>
            <Svg width={16} height={16} viewBox="0 0 16 16"><Path d="m3 8.5 3.5 3.500L13 4.5" stroke={paper} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg>
          </Animated.View>
        </View>
      </Animated.View>
      <View className="items-center">
        {/* The longest name still fits half of the smallest phone at this size. */}
        <Text maxFontSizeMultiplier={1.6} className="text-center text-body-lg font-bold text-text-primary">{choice.name}</Text>
        {choice.examples ? <Text className="text-center text-caption text-text-secondary">{choice.examples}</Text> : null}
      </View>
    </Pressable>
  );
}
