import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import type { DocsGlyph } from "@/lib/docsPage";

type Sticker = "signature" | "members" | "invite" | "events" | "sample" | "email" | "key" | "receipt" | DocsGlyph | "bag" | "light" | "dark" | "search" | "wallet"
  | "pin" | "folder" | "gift" | "building" | "settings" | "priorities" | "shield" | "clock" | "tour" | "swatches" | "sound";

/** Flat paper illustrations shared by the header, Home, Docs and Alerts. */
export function PrintSticker({ name, size = 40 }: { name: Sticker; size?: number }) {
  const theme = useThemeColors();
  const ink = colors.light.actionYellowOn;
  const paper = colors.light.surface;
  const yellow = colors.light.actionYellow;
  return (
    <Svg width={size} height={size} viewBox="0 0 44 44" aria-hidden pointerEvents="none">
      <G fill={paper} stroke={ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        {name === "signature" && (
          <>
            <Path d="M6 4h22l7 7v26a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
            <Path d="M10 12h10M10 18h7M9 33q7-18 6-5t6 2" fill="none" />
            <Path d="m21 31 1-8 13-13q2-2 4 0l2 2q2 2 0 4L28 29Z" fill={yellow} />
            <Path d="m22 23 6 6m3-15 6 6" fill="none" />
          </>
        )}
        {name === "members" && (
          <>
            <Path d="M19 33q0-12 11-12t11 12v2H19Z" />
            <Circle cx={30} cy={15} r={7} />
            <Path d="M3 38v-3q0-13 13-13t13 13v3Z" fill={yellow} />
            <Circle cx={16} cy={14} r={9} fill={yellow} />
            <Path d="M13 16q3 3 6 0" fill="none" strokeWidth={2} />
          </>
        )}
        {name === "invite" && (
          <G transform="rotate(-8 22 22)">
            <Rect x={3} y={5} width={33} height={33} rx={5} />
            <Path d="M9 11h7v7H9Zm14 0h7v7h-7ZM9 25h7v7H9Z" fill={ink} />
            <Circle cx={32} cy={31} r={10} fill={yellow} />
            <Path d="M32 26v10m-5-5h10" />
          </G>
        )}
        {name === "events" && (
          <G transform="rotate(7 22 22)">
            <Rect x={4} y={7} width={36} height={33} rx={5} />
            <Path d="M4 17v-5q0-5 5-5h26q5 0 5 5v5Z" fill={yellow} />
            <Path d="M13 4v7m18-7v7" />
            <Path d="m22 20 2.8 5 6 .9-4.4 4.2 1 6-5.4-3-5.4 3 1-6-4.4-4.2 6-.9Z" fill={yellow} strokeWidth={2} />
          </G>
        )}
        {name === "sample" && (
          <>
            <G transform="rotate(-16 20 22)">
              <Rect x={5} y={5} width={25} height={33} rx={3} fill={yellow} />
              <Path d="M10 11h13m-13 5h7" />
            </G>
            <G transform="rotate(9 25 22)">
              <Rect x={11} y={5} width={27} height={33} rx={3} />
              <Circle cx={28} cy={15} r={4} fill={yellow} />
              <Path d="M15 27l7-9 5 6 3-3 4 6Z" fill={yellow} />
              <Path d="M16 32h12" />
            </G>
          </>
        )}
        {name === "email" && (
          <G transform="rotate(-7 22 22)">
            <Rect x={3} y={9} width={38} height={27} rx={4} fill={yellow} />
            <Path d="m5 34 14-12h6l14 12q-1 2-4 2H9q-3 0-4-2Z" />
            <Path d="M4 12q1-3 4-3h28q3 0 4 3L25 24q-3 2-6 0Z" />
          </G>
        )}
        {name === "key" && (
          <G transform="rotate(-42 22 22)">
            <Path d="M21 18h19v10h-5v-4h-4v3h-5v-3h-5a10 10 0 1 1 0-6Z" fill={yellow} />
            <Circle cx={9} cy={21} r={3} />
          </G>
        )}
        {name === "receipt" && (
          <G transform="rotate(7 22 22)">
            <Path d="M8 40V4l5 3 5-3 5 3 5-3 6 3v33l-6-3-5 3-5-3-5 3-3-2Z" />
            <Path d="M14 14h14m-14 6h9m-9 6h5" />
            <Circle cx={32} cy={29} r={9} fill={yellow} />
            <Path d="m28 29 3 3 5-6" fill="none" />
          </G>
        )}
        {name === "pin" && (
          <>
            <Path d="M22 41C16 34 7 25 7 17a15 15 0 0 1 30 0c0 8-9 17-15 24Z" fill={yellow} />
            <Circle cx={22} cy={17} r={6} />
          </>
        )}
        {name === "folder" && (
          <>
            <Path d="M4 34V10q0-4 4-4h10l5 6h12q3 0 3 3v19Z" fill={yellow} />
            <Path d="M4 36l4-16q.5-2 3-2h30l-4 17q-.5 2-3 2H6Z" />
            <Path d="M15 25h13" />
          </>
        )}
        {name === "gift" && (
          <>
            <Path d="M22 15C-1 16 10-7 22 15c12-22 23 1 0 0Z" />
            <Rect x={7} y={18} width={30} height={21} rx={3} fill={yellow} />
            <Rect x={4} y={14} width={36} height={9} rx={2} fill={yellow} />
            <Path d="M19 14h6v25h-6Z" />
          </>
        )}
        {name === "building" && (
          <>
            <Path d="M7 39V6h22v33Z" fill={yellow} />
            <Path d="M24 39V17h14v22ZM13 13h2m6 0h2m-10 7h2m-2 7h2m15-3h2m-2 7h2" />
          </>
        )}
        {name === "settings" && (
          <>
            <Path d="m17 4 10 0 1 6 5 3 5-1 4 9-5 4-1 5 1 4-8 6-5-4h-5l-5 4-8-6 2-6-2-4-4-3 4-9 5 1 5-3Z" fill={yellow} />
            <Circle cx={22} cy={22} r={7} />
          </>
        )}
        {name === "sound" && (
          <G transform="rotate(-6 22 22)">
            <Path d="M12 16 21 8q4-3 4 2v24q0 5-4 2l-9-8Z" fill={yellow} />
            <Rect x={4} y={15} width={10} height={14} rx={3} />
            <Path d="M30 16q6 6 0 12m5-17q11 11 0 22" fill="none" stroke={theme.textPrimary} strokeWidth={3} />
          </G>
        )}
        {name === "priorities" && (
          <>
            <Path d="M5 14h34M5 30h34" stroke={theme.textPrimary} strokeWidth={4} />
            <Circle cx={15} cy={14} r={7} fill={yellow} />
            <Circle cx={30} cy={30} r={7} />
          </>
        )}
        {name === "swatches" && (
          <>
            <Rect x={5} y={26} width={36} height={14} rx={3} />
            <Path d="M31 26v14" />
            <G transform="rotate(-42 12 33)">
              <Rect x={5} y={26} width={36} height={14} rx={3} fill={yellow} />
              <Path d="M31 26v14" />
            </G>
            <Rect x={5} y={4} width={14} height={36} rx={3} />
            <Path d="M5 15h14v10H5Z" fill={yellow} />
            <Circle cx={12} cy={33} r={2} fill={ink} stroke="none" />
          </>
        )}
        {name === "shield" && (
          <>
            <Path d="M22 3q7 6 17 6c0 19-6 26-17 32C11 35 5 28 5 9q10 0 17-6Z" fill={yellow} />
            <Path d="m14 21 6 6 10-12" strokeWidth={4} fill="none" />
          </>
        )}
        {name === "clock" && (
          <G transform="rotate(-8 22 22)">
            <Circle cx={22} cy={22} r={19} fill={yellow} />
            <Circle cx={22} cy={22} r={14} />
            <Path d="M22 13v9l7 4" strokeWidth={3.5} fill="none" />
            <Circle cx={22} cy={22} r={1.5} fill={ink} />
          </G>
        )}
        {name === "tour" && (
          <>
            <Circle cx={22} cy={22} r={18} />
            <Path d="m17 13 14 9-14 9Z" fill={yellow} />
          </>
        )}
        {name === "bag" && (
          <>
            <Path d="M7 14h30l3 23q0 3-4 3H8q-4 0-4-3Z" fill={yellow} />
            <Path d="M14 17V12a8 8 0 0 1 16 0v5" fill="none" strokeWidth={4.8} />
            <Path d="M14 17V12a8 8 0 0 1 16 0v5" fill="none" stroke={paper} strokeWidth={2} />
            <Path d="M14 25v1m16-1v1m-12 3q4 5 8 0" strokeWidth={3} fill="none" />
          </>
        )}
        {name === "light" && (
          <>
            <Path stroke={theme.textPrimary} d="M22 2v4m0 32v4M2 22h4m32 0h4M8 8l3 3m22 22 3 3M8 36l3-3m22-22 3-3" strokeWidth={3.5} />
            <Circle cx={22} cy={22} r={11.5} fill={yellow} strokeWidth={3} />
            <Path d="M16 20v1m12-1v1m-9 4q3 3 6 0" fill="none" />
          </>
        )}
        {name === "dark" && (
          <>
            <Path d="M24 3a18.5 18.5 0 1 0 16 23Q17 29 24 3Z" fill={yellow} strokeWidth={3} />
            <Path d="m34 4 1.8 5.2L41 11l-5.2 1.8L34 18l-1.8-5.2L27 11l5.2-1.8Z" />
            <Path d="M10 23q3 4 6 0" fill="none" />
          </>
        )}
        {name === "search" && (
          <>
            <Path d="m29 24 12 12q2 3-1 5-3 2-5 0L23 29Z" fill={yellow} />
            <Circle cx={18} cy={18} r={15} strokeWidth={3} />
            <Path d="M10 17q1-6 7-7" fill="none" strokeWidth={3} />
          </>
        )}
        {name === "wallet" && (
          <G transform="rotate(-7 22 22)">
            <Rect x={3} y={10} width={35} height={27} rx={5} />
            <Path d="m8 15 22-12 6 13" fill={yellow} />
            <Path d="M3 14q1 3 6 3h28v19q0 3-4 3H8q-5 0-5-5Z" fill={yellow} />
            <Path d="M41 22H30a5 5 0 0 0 0 10h11Z" />
            <Circle cx={31} cy={27} r={0.8} fill={ink} />
          </G>
        )}
        {name === "document" && (
          <>
            <Rect x={6} y={5} width={28} height={34} rx={3} fill={yellow} transform="rotate(-10 20 22)" />
            <Path d="M13 4h17l9 9v24q0 3-3 3H13q-3 0-3-3V7q0-3 3-3Z" />
            <Path d="M29 4v10h10" fill={yellow} />
            <Path d="M16 20h16M16 26h12M16 32h7" />
          </>
        )}
        {name === "booklet" && (
          <G transform="rotate(6 22 22)">
            <Rect x={8} y={4} width={30} height={37} rx={4} />
            <Rect x={8} y={3} width={30} height={34} rx={4} fill={yellow} />
            <Path d="M4 10h8m-8 7h8m-8 7h8m-8 7h8" strokeWidth={3} />
            <Rect x={17} y={10} width={15} height={9} rx={1} strokeWidth={2} />
          </G>
        )}
        {name === "hardbound" && (
          <G transform="rotate(-6 22 22)">
            <Path d="M7 11q0-6 6-6h24v35H12q-5 0-5-5Z" fill={ink} />
            <Path d="M7 35V10q0-6 6-6h23v26H13q-5 0-6 5Z" fill={yellow} />
            <Path d="M36 30H12a5 5 0 0 0 0 10h24q-3-5 0-10Z" />
            <Path d="M13 5v24m6-17h11m-9 5h7" />
            <Path d="M24 34v8l3-2 3 2v-8Z" fill={yellow} strokeWidth={1.5} />
          </G>
        )}
        {name === "layers" && (
          <>
            <Path d="m2 29 20-10 20 10-20 11Z" />
            <Path d="m2 22 20-10 20 10-20 11Z" fill={yellow} />
            <Path d="M2 15 22 4l20 11-20 11Z" />
            <Circle cx={22} cy={15} r={5} fill={yellow} strokeWidth={2} />
          </>
        )}
        {name === "id" && (
          <G transform="rotate(7 22 22)">
            <Rect x={2} y={8} width={40} height={28} rx={4} />
            <Path d="M7 30q0-8 8-8t8 8Z" fill={yellow} />
            <Circle cx={15} cy={18} r={5} fill={yellow} />
            <Path d="M28 18h8m-8 6h6" />
          </G>
        )}
        {name === "certificate" && (
          <>
            <Rect x={3} y={6} width={37} height={28} rx={3} />
            <Path d="M12 14h18M9 21h12m-12 6h8" />
            <Path d="m27 30-3 11 7-4 7 4-3-11" fill={yellow} />
            <Circle cx={31} cy={27} r={7} fill={yellow} />
          </>
        )}
        {name === "photo" && (
          <G transform="rotate(-6 22 22)">
            <Rect x={4} y={4} width={36} height={36} rx={3} />
            <Circle cx={29} cy={14} r={4} fill={yellow} />
            <Path d="m9 26 8-10 9 10 5-5 4 6v5H9Z" fill={yellow} />
          </G>
        )}
      </G>
    </Svg>
  );
}
