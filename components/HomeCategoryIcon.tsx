import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";

import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import type { CategoryGlyph } from "@/lib/categoryLook";

type Props = {
  glyph: CategoryGlyph;
  express: boolean;
  size?: number;
};

// The printed areas stay yellow and white on both canvases. Free-standing
// details (the handle and sound rays) need the current theme's contrast.
const paper = colors.light.surface;
const ink = colors.light.actionYellowOn;
const yellow = colors.light.actionYellow;

export function HomeCategoryIcon({ glyph, express, size = 48 }: Props) {
  const { textPrimary } = useThemeColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 52 52" aria-hidden pointerEvents="none">
      <G fill={yellow} stroke={ink} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round">
        {glyph === "megaphone" && (
          <>
            <Path d="M11 33l4 12q.5 1.5 2 1l4-1.5q1.5-.5.7-2L17 31" fill={textPrimary} />
            <Path d="M7 23C18 19 22 14 29 7l9 29c-10-3-16-4-27 0C3 39-2 26 7 23Z" />
            <Path d="M9 22l4 13 6-1-5-14Z" fill={paper} />
            <Ellipse cx={33.5} cy={21.5} rx={4.8} ry={15.5} transform="rotate(-17 33.5 21.5)" />
            <Path d="M41 13l4-4m0 11 5-1m-5 8 4 2" stroke={textPrimary} strokeWidth={2.6} />
          </>
        )}
        {glyph === "shirt" && (
          <>
            <Path d="M19 7Q26 12 33 7l8 3 9 10-7 7-4-4 1 21H12l1-21-4 4-7-7 9-10Z" />
            <Path d="M16 8l3-1q7 5 14 0l3 1q-10 12-20 0Z" fill={paper} />
            <Path d="M20 23c1.5 6 10.5 6 12 0" fill="none" strokeWidth={2.8} />
          </>
        )}
        {glyph === "award" && (
          <>
            <Path d="M14 29 7 45l8-1 4 6 7-16 7 16 4-6 8 1-7-16" fill={paper} />
            <Path d="M21 4Q26-1 31 4Q38 2 39 9Q46 11 44 17Q49 22 44 27Q45 33 39 34Q37 41 31 39Q26 44 21 39Q15 41 13 34Q7 33 8 27Q3 22 8 17Q6 11 13 9Q14 2 21 4Z" />
            <Path d="m26 11 3.5 7 8 1-6 6 1.5 8-7-4-7 4 1.5-8-6-6 8-1Z" fill={paper} />
          </>
        )}
        {glyph === "box" && (
          <>
            <Path d="M6 16 25 5l21 6v25L28 47 6 40Z" />
            <Path d="m6 16 22 6 18-11M28 22v25" fill="none" />
            <Ellipse cx={17} cy={31} rx={6} ry={6.6} fill={paper} />
            <Ellipse cx={37} cy={28} rx={2.6} ry={5} fill={ink} />
          </>
        )}
        {(glyph === "book" || glyph === "sheet") && (
          <G fill={paper}>
            {glyph === "book" && <Path d="M15 14 5 17q-3 1-2 5l6 23q1 4 5 3l16-4Z" />}
            <Path d="M14 10 39 7q4 0 4 4l3 22-10 11-19 3q-4 0-4-4l-3-28q0-4 4-5Z" />
            <Path d="m36 44-1-7q0-3 3-3l8-1Z" fill={yellow} />
            <Path d="m19 23 15-2m-14 9 15-2" />
            {express && (
              <G testID="express-badge">
                <Circle cx={41} cy={11} r={9.5} fill={yellow} />
                <Path d="m42 5-5.5 7H41l-1 5 5.5-7H41Z" fill={ink} strokeWidth={1.2} />
              </G>
            )}
          </G>
        )}
      </G>
    </Svg>
  );
}
