import type { ReactNode } from "react";
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Pressable } from "@/components/Pressable";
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
  fillHeight = false,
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
  /** Only for panels in a sized slot. Dialogs and labels must fit their content. */
  fillHeight?: boolean;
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
          flexGrow: fillHeight ? 1 : 0,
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

/**
 * The small overline labels (LEVEL n · NOW, UPGRADE, DONE, BONUS…): the app's
 * medium cut at 10/14, the report's label size. Press Start 2P is kept for the
 * game's headings, buttons and Xeno's bubble, where it reads at a glance.
 */
export function QuestLabel({
  color,
  bold = false,
  fit = false,
  style,
  children,
  testID,
}: {
  color: string;
  bold?: boolean;
  /** Only for compact labels inside the street illustration and step icons. */
  fit?: boolean;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <Text
      testID={testID}
      numberOfLines={fit ? 1 : undefined}
      adjustsFontSizeToFit={fit}
      style={[{ fontFamily: bold ? fontFamily.bold : fontFamily.medium, fontSize: 10, lineHeight: 14, letterSpacing: 0.4, color }, style]}
    >
      {children}
    </Text>
  );
}

/** Allow labels to wrap on the same button used by the level, its dialog and the reward. */
export function QuestButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <PixelPanel fill={questColors.yellow} line={questColors.ink} bevel={questColors.yellowBevel} bevelHeight={5} radius={6}>
        <View style={{ minHeight: 52, justifyContent: "center", paddingHorizontal: 8, paddingTop: 8, paddingBottom: 12 }}>
          <PixelText size={9} color={questColors.yellowOn} style={{ textAlign: "center" }}>
            {label}
          </PixelText>
        </View>
      </PixelPanel>
    </Pressable>
  );
}

export function PixelText({
  size,
  color,
  style,
  children,
  testID,
  numberOfLines,
  adjustsFontSizeToFit,
}: {
  size: number;
  color: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  testID?: string;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
}) {
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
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
/** LV3: the report's low step-through scooter, two small wheels and a raised handlebar. */
export function ScooterIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M10 6.5h3l2 4.5" />
      <Path d="M5.5 15l1.5-4h10.5l1.5 4" />
      <Path d="M7 17h10" />
      <Circle cx={5} cy={17} r={2} />
      <Circle cx={19} cy={17} r={2} />
    </Svg>
  );
}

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
