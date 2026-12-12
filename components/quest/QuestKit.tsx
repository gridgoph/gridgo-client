import type { ReactNode } from "react";
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import { fontFamily } from "@/constants/fonts";
import { questColors } from "@/constants/theme";
import { useThemeName } from "@/hooks/useTheme";

/**
 * The 8-bit pieces of Xeno's Printshop Builder (gridgo-client#571): one chunky
 * panel, the pixel star and the pixel type, so every box on the screen is
 * built the same way the report draws it.
 */

export type QuestPalette = (typeof questColors)["light"] | (typeof questColors)["dark"];

export function useQuestPalette(): QuestPalette {
  return questColors[useThemeName()];
}

/**
 * A box with a hard outline, an inner bevel along its bottom edge and an
 * optional hard drop below it — never a soft shadow.
 */
export function PixelPanel({
  fill,
  line,
  lineWidth = 3,
  bevel,
  bevelHeight = 4,
  drop,
  dropHeight = 6,
  radius = 6,
  style,
  children,
  testID,
}: {
  fill: string;
  line: string;
  lineWidth?: number;
  bevel?: string;
  bevelHeight?: number;
  drop?: string;
  dropHeight?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[{ marginBottom: drop ? dropHeight : 0 }, style]}>
      {drop ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: dropHeight,
            bottom: -dropHeight,
            borderRadius: radius,
            backgroundColor: drop,
          }}
        />
      ) : null}
      <View
        style={{
          flexGrow: 1,
          borderRadius: radius,
          borderWidth: lineWidth,
          borderColor: line,
          backgroundColor: fill,
          overflow: "hidden",
        }}
      >
        {bevel ? (
          <View
            pointerEvents="none"
            style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bevelHeight, backgroundColor: bevel }}
          />
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** Press Start 2P, the game's face: headings, buttons, bubbles and labels. */
export function PixelText({
  size,
  color,
  style,
  children,
  testID,
  numberOfLines,
}: {
  size: number;
  color: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  testID?: string;
  numberOfLines?: number;
}) {
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      style={[{ fontFamily: fontFamily.pixel, fontSize: size, lineHeight: Math.round(size * 1.5), color }, style]}
    >
      {children}
    </Text>
  );
}

/**
 * The report's pixel star: five cells wide, six tall with its tip.
 *   ..#..
 *   #####
 *   .###.
 *   #####
 *   ##.##
 *   #...#
 */
const STAR_ROWS = ["..#..", "#####", ".###.", "#####", "##.##", "#...#"] as const;

export function PixelStar({ cell, color, testID }: { cell: number; color: string; testID?: string }) {
  return (
    <View testID={testID} style={{ width: cell * 5, height: cell * STAR_ROWS.length }}>
      {STAR_ROWS.map((row, y) =>
        row.split("").map((mark, x) =>
          mark === "#" ? (
            <View
              key={`${x}-${y}`}
              style={{ position: "absolute", left: x * cell, top: y * cell, width: cell, height: cell, backgroundColor: color }}
            />
          ) : null,
        ),
      )}
    </View>
  );
}

/** LV4's rooftop sign: a board on two posts (no Lucide glyph draws it). */
export function RooftopSignIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 3h16v8H4z" />
      <Path d="M8 7h8" />
      <Path d="M8 11v10" />
      <Path d="M16 11v10" />
    </Svg>
  );
}
