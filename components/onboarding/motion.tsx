import type { ReactNode } from "react";
import { Text, View, type ViewStyle } from "react-native";
import Animated, { interpolate, useAnimatedStyle, type AnimatedStyle, type SharedValue } from "react-native-reanimated";

import { ink, paper } from "./art";

/** One property's value at each stop. `x` and `y` are stage units from the centre. */
export type Track = {
  at: readonly number[];
  x?: readonly number[];
  y?: readonly number[];
  scale?: readonly number[];
  turn?: readonly number[];
  opacity?: readonly number[];
};

/** A slow bob, `idle` running 0 to 1 and round again. */
export type Bob = { idle: SharedValue<number>; y?: number; turn?: number; phase?: number };

/**
 * Where a piece is for a pager position. Nothing here is time: swiping back
 * plays it backwards, and a still position is a finished picture, which is what
 * reduced motion shows.
 */
export function useTrack(position: SharedValue<number>, unit: number, track: Track, bob?: Bob) {
  return useAnimatedStyle(() => {
    const t = position.get();
    const read = (values: readonly number[] | undefined, rest: number) =>
      values ? interpolate(t, track.at as number[], values as number[], "clamp") : rest;
    const wave = bob ? Math.sin((bob.idle.get() + (bob.phase ?? 0)) * Math.PI * 2) : 0;
    return {
      opacity: read(track.opacity, 1),
      transform: [
        { translateX: read(track.x, 0) * unit },
        { translateY: (read(track.y, 0) + wave * (bob?.y ?? 0)) * unit },
        { rotate: `${read(track.turn, 0) + wave * (bob?.turn ?? 0)}deg` },
        { scale: read(track.scale, 1) },
      ],
    };
  });
}

/** A piece of the scene, centred on the stage. Laid out at its real size so it stays sharp. */
export function Piece({ unit, width, height, style, children }: {
  unit: number;
  width: number;
  height: number;
  style?: AnimatedStyle<ViewStyle> | (AnimatedStyle<ViewStyle> | ViewStyle)[];
  children: ReactNode;
}) {
  const box: ViewStyle = {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: width * unit,
    height: height * unit,
    marginLeft: (-width * unit) / 2,
    marginTop: (-height * unit) / 2,
  };
  return <Animated.View style={[box, style]}>{children}</Animated.View>;
}

const TAG_TEXT_SCALE = 1.2;

/** Whether a tag's 36-unit box holds its line of text, padding and border. A smaller one cuts the letters. */
export function tagFits(unit: number, fontScale: number): boolean {
  return 36 * unit >= 16 + 20 * Math.min(fontScale, TAG_TEXT_SCALE);
}

/** A small floating tag. The words repeat what the page says, so it is decoration. */
export function Tag({ children, tone = "paper", icon, onWidth }: {
  children: string;
  tone?: "paper" | "ink";
  icon?: ReactNode;
  onWidth?: (width: number) => void;
}) {
  const dark = tone === "ink";
  return (
    <View
      onLayout={onWidth ? ({ nativeEvent }) => onWidth(Math.ceil(nativeEvent.layout.width)) : undefined}
      style={{
        flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center",
        borderRadius: 999, borderWidth: 2, borderColor: dark ? paper : ink,
        paddingHorizontal: 12, paddingVertical: 6,
        backgroundColor: dark ? ink : paper,
      }}
    >
      {icon}
      <Text className="text-body font-bold" maxFontSizeMultiplier={TAG_TEXT_SCALE} numberOfLines={1} style={{ color: dark ? paper : ink }}>
        {children}
      </Text>
    </View>
  );
}
