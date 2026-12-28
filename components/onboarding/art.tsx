import type { ReactNode } from "react";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import type { PrintKind } from "@/lib/firstPrint";

/**
 * The onboarding sticker set: flat ink, paper and the app's spot colours.
 *
 * Every drawing here is one loose piece of the scene, so `PrintJourney` can move
 * them apart. Prints carry a paper edge like a die-cut sticker, which also keeps
 * their ink outline readable on the black canvas.
 */
export const { actionYellow: gold, actionYellowOn: ink, surface: paper } = colors.light;
export const mint = "#85DCC1";
export const sky = "#A7D8FF";
export const coral = "#FF856C";
export const deep = "#295849";

const line = { stroke: ink, strokeWidth: 4, strokeLinejoin: "round", strokeLinecap: "round" } as const;
const edge = { stroke: paper, fill: paper, strokeWidth: 15, strokeLinejoin: "round", strokeLinecap: "round" } as const;

function Art({ box, children }: { box: string; children: ReactNode }) {
  return (
    <Svg viewBox={box} width="100%" height="100%" aria-hidden pointerEvents="none">
      {children}
    </Svg>
  );
}

const STAR = "M0-20 6-6.5 20-5 9.5 4.5 12.5 19 0 11.5-12.5 19-9.5 4.5-20-5-6-6.500Z";
const TEE = "M44 18Q60 30 76 18L95 25 114 48 99 63 89 55 91 104H29L31 55 21 63 6 48 25 25Z";
const SEAL = "M60 10Q69 1 76 11 88 9 90 21 101 26 96 37 104 47 95 55 96 67 84 69 78 80 67 75 60 82 53 75 42 80 36 69 24 67 25 55 16 47 24 37 19 26 30 21 32 9 44 11 51 1 60 10Z";
const RIBBONS = "M36 66 24 110 42 105 53 116 60 84 67 116 78 105 96 110 84 66Z";

/** One print, 128 square. The same drawing is a tile, the hero of the story and the result. */
export function PrintArt({ kind }: { kind: PrintKind }) {
  return (
    <Art box="-4 -4 128 128">
      {kind === "sticker" && (
        <>
          <Circle cx={60} cy={60} r={46} {...edge} />
          <G {...line}>
            <Path d="M106 60A46 46 0 1 0 60 106Q64 68 106 60Z" fill={coral} />
            <Path d={STAR} transform="translate(51 50) rotate(-12)" fill={gold} strokeWidth={3.5} />
            <Path d="M60 106Q64 68 106 60 92 92 60 106Z" fill={paper} />
          </G>
        </>
      )}
      {kind === "tarp" && (
        <G transform="rotate(-5 60 60)">
          <Path d="M10 29h100v62H10Z" {...edge} />
          <G {...line}>
            <Path d="M10 29 1 19m109 10 9-10M10 91l-9 10m109-10 9 10" strokeWidth={3.5} fill="none" />
            <Rect x={8} y={27} width={104} height={66} rx={4} fill={sky} />
            <Circle cx={80} cy={49} r={12} fill={gold} strokeWidth={3.5} />
            <Path d="M10 83 38 51 60 73 74 62 110 85V89q0 2-2 2H12q-2 0-2-2Z" fill={mint} strokeWidth={3.5} />
            <Path d="M22 40h22" strokeWidth={5} />
            {[[15, 34], [105, 34], [15, 86], [105, 86]].map(([x, y]) => (
              <Circle key={`${x}-${y}`} cx={x} cy={y} r={3} fill={paper} strokeWidth={2.5} />
            ))}
          </G>
        </G>
      )}
      {kind === "document" && (
        <>
          <Path d="M20 24 84 10 104 32 98 108 34 110Z" {...edge} />
          <G {...line}>
            <Rect x={22} y={16} width={68} height={88} rx={6} fill={gold} transform="rotate(-10 56 60)" />
            <Path d="M40 11h40l20 20v72q0 6-6 6H40q-6 0-6-6V17q0-6 6-6Z" fill={paper} />
            <Path d="M80 11v14q0 6 6 6h14" fill={coral} />
            <Path d="M47 34h19M47 48h38" />
            <Path d="M48 94V80m13 14V68m13 26V74m13 20V62" stroke={mint} strokeWidth={8} strokeLinecap="butt" />
            <Path d="M44 96h46" strokeWidth={3.5} />
          </G>
        </>
      )}
      {kind === "shirt" && (
        <>
          <Path d={TEE} {...edge} />
          <G {...line}>
            <Path d={TEE} fill={mint} />
            <Path d="M44 18Q60 42 76 18" fill={paper} />
            <Circle cx={60} cy={69} r={17} fill={gold} strokeWidth={3.5} />
            <Path d="M46 78 56 64 63 73 67 69 74 78Q61 91 46 78Z" fill={coral} strokeWidth={3} />
          </G>
        </>
      )}
      {kind === "award" && (
        <>
          <Path d={RIBBONS} {...edge} />
          <Path d={SEAL} {...edge} />
          <G {...line}>
            <Path d={RIBBONS} fill={coral} />
            <Path d={SEAL} fill={gold} />
            <Circle cx={60} cy={43} r={24} fill={paper} strokeWidth={3.5} />
            <Path d={STAR} transform="translate(60 43) scale(.72)" fill={mint} strokeWidth={4.5} />
          </G>
        </>
      )}
      {kind === "box" && (
        <>
          <Path d="M60 12 106 34V86L60 110 14 86V34Z" {...edge} />
          <G {...line}>
            <Path d="M14 34 60 57V110L14 86Z" fill={sky} />
            <Path d="M106 34 60 57V110L106 86Z" fill={coral} />
            <Path d="M60 12 106 34 60 57 14 34Z" fill={gold} />
            <Path d="M24 53 48 65M24 66 48 78" strokeWidth={3.5} />
            <Path d="M72 74 94 63V78L72 89Z" fill={paper} strokeWidth={3.5} />
            <Path d="M43 26 77 42" strokeWidth={3.5} />
          </G>
        </>
      )}
    </Art>
  );
}

/** The mailer's inside and raised flap, drawn behind the print. 160 by 130. */
export function MailerBack() {
  return (
    <Art box="0 0 160 130">
      <Path d="M8 54 80 8 152 54V80H8Z" fill={ink} {...line} />
      <Path d="M20 55 80 17 140 55Z" fill={deep} />
    </Art>
  );
}

/** The mailer's front, with the nine dots printed on it. Covers the print's lower half. */
export function MailerFront() {
  return (
    <Art box="0 0 160 130">
      <G {...line}>
        <Path d="M8 54 80 92 152 54V116q0 10-10 10H18q-10 0-10-10Z" fill={paper} />
        <Path d="M10 122 62 84q18 14 36 0l52 38" fill={paper} />
        {Array.from({ length: 9 }, (_, i) => (
          <Circle key={i} cx={22 + (i % 3) * 8} cy={84 + Math.floor(i / 3) * 8} r={3} stroke="none"
            fill={i === 2 ? gold : ink} />
        ))}
      </G>
    </Art>
  );
}

/** A QR slip. The check is a separate piece, because review comes after paying. 70 by 84. */
export function QrSlip() {
  return (
    <Art box="0 0 70 84">
      <G {...line}>
        <Path d="M6 4H64V78L54.3 72 44.7 78 35 72 25.3 78 15.7 72 6 78Z" fill={paper} />
        <Path d="M17 15h13v13H17Zm23 0h13v13H40ZM17 38h13v13H17Z" fill="none" />
        <Path d="M41 39v1m11-1v1m-6 5v1m7 5v1m-12-1v1M20 62h30" />
      </G>
    </Art>
  );
}

export function CheckBadge() {
  return (
    <Art box="0 0 60 60">
      <Circle cx={30} cy={30} r={25} fill={mint} {...line} />
      <Path d="m19 31 8 8 15-17" fill="none" {...line} strokeWidth={6.5} />
    </Art>
  );
}

/** The loupe a print shop checks artwork with. 120 square, lens centred at 48, 48. */
export function Loupe() {
  return (
    <Art box="0 0 120 120">
      <G {...line}>
        <Path d="m76 76 30 30" strokeWidth={19} />
        <Path d="m80 80 26 26" stroke={coral} strokeWidth={11} />
        <Circle cx={48} cy={48} r={40} fill={sky} fillOpacity={0.35} />
        <Circle cx={48} cy={48} r={40} fill="none" stroke={ink} strokeWidth={11} />
        <Circle cx={48} cy={48} r={40} fill="none" stroke={paper} strokeWidth={4} />
        <Path d="M25 45q3-16 18-20" stroke={paper} strokeWidth={6} fill="none" />
      </G>
    </Art>
  );
}

/** Crop marks close in on the print. In the theme's ink: they stand on the canvas. */
export function CropMarks() {
  const { textPrimary } = useThemeColors();
  return (
    <Art box="0 0 200 200">
      <Path d="M8 44V8h36M156 8h36v36M192 156v36h-36M44 192H8v-36" fill="none" stroke={textPrimary}
        strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    </Art>
  );
}

/** The delivery scooter, facing the way the story runs. The parcel is its load. 230 by 180; wheels are separate. */
export function Scooter() {
  return (
    <Art box="0 0 230 180">
      {/* The die-cut edge, so black parts read on a black canvas. */}
      <G {...edge}>
        <Path d="M8 100h78M18 100l20 22M172 66 160 40m-20 2 22-4m2-4 12-14" strokeWidth={19} fill="none" />
        <Path d="M34 150q-10-44 26-48h46q9 0 12 9l8 26h36q9 0 13-9l4-10 12 6q-3 28-27 32H56q-16 2-22-6Z" />
        <Path d="M54 101q2-15 18-15h40q14 0 10 15Z" />
        <Path d="M160 70q14-8 22 2l14 52q2 9-8 9-9 0-12-8ZM174 52q18-5 22 9 0 8-9 8l-11-2Z" />
        <Path d="M170 62 190 150" strokeWidth={20} />
        <Circle cx={179} cy={16} r={8} />
      </G>
      <G {...line}>
        <Path d="M8 100h78" strokeWidth={9} />
        <Path d="M18 100l20 22M70 100v14" strokeWidth={6} />
        {/* front fork, shield and bar */}
        <Path d="M170 62 190 150" strokeWidth={10} />
        <Path d="M160 70q14-8 22 2l14 52q2 9-8 9-9 0-12-8Z" fill={paper} />
        <Path d="M172 66 160 40m-20 2 22-4" strokeWidth={7} fill="none" />
        <Path d="M164 34l12-14" strokeWidth={4} />
        <Circle cx={179} cy={16} r={8} fill={sky} />
        <Path d="M174 52q18-5 22 9 0 8-9 8l-11-2Z" fill={gold} />
        {/* body and foot board */}
        <Path d="M34 150q-10-44 26-48h46q9 0 12 9l8 26h36q9 0 13-9l4-10 12 6q-3 28-27 32H56q-16 2-22-6Z" fill={coral} />
        <Path d="M46 134q8-14 28-14h30" stroke={paper} strokeWidth={5} fill="none" />
        <Path d="M54 101q2-15 18-15h40q14 0 10 15Z" fill={ink} />
        <Path d="M66 92h30" stroke={paper} strokeWidth={3} opacity={0.6} />
      </G>
    </Art>
  );
}

export function Wheel() {
  return (
    <Art box="0 0 48 48">
      <Circle cx={24} cy={24} r={24} fill={paper} />
      <Circle cx={24} cy={24} r={20} fill={ink} />
      <Circle cx={24} cy={24} r={11} fill={paper} />
      <Path d="M24 14v20M14 24h20" stroke={ink} strokeWidth={3} />
      <Circle cx={24} cy={24} r={3.5} fill={gold} />
    </Art>
  );
}

/** The customer's front door. 150 by 210, standing on the ground line. */
export function FrontDoor() {
  return (
    <Art box="0 0 150 210">
      <G {...line}>
        <Path d="M18 50h114v158H18Z" fill={paper} />
        <Path d="M40 208V82q0-10 10-10h50q10 0 10 10v126Z" fill={mint} />
        <Path d="M52 86h46v36H52Z" fill={sky} />
        <Path d="M75 86v36M52 104h46" strokeWidth={3.5} />
        <Path d="M56 140h38v50H56Z" fill="none" strokeWidth={3.5} />
        <Circle cx={101} cy={148} r={4} fill={gold} strokeWidth={3} />
        <Path d="M12 26h126l8 30q0 12-12 12t-12-12q0 12-12 12T98 56q0 12-12 12T75 56q0 12-12 12T52 56q0 12-12 12T28 56q0 12-12 12T4 56Z" fill={coral} />
        <Path d="M40 26 28 56M64 26 52 56M86 26l12 30m12-30 12 30" strokeWidth={3} />
        <Path d="M30 208h90" strokeWidth={6} />
      </G>
    </Art>
  );
}

/** The bell hangs from its top, so it swings from there. 110 square. */
export function Bell() {
  return (
    <Art box="0 0 110 110">
      <Circle cx={55} cy={16} r={9} fill={gold} {...line} />
      <Circle cx={55} cy={88} r={13} fill={coral} {...line} />
      <Path d="M23 60V52a32 32 0 0 1 64 0v8q0 11 8 16c8 5 5 12-2 12H17c-7 0-10-7-2-12q8-5 8-16Z" fill={gold} {...line} />
      <Path d="M35 52q0-14 13-18" fill="none" stroke={paper} strokeWidth={6} strokeLinecap="round" />
    </Art>
  );
}

export function RingLines() {
  const { textPrimary } = useThemeColors();
  return (
    <Art box="0 0 150 90">
      <Path d="M22 20Q8 38 14 60M6 10Q-8 38 0 66M128 20q14 18 8 40M144 10q14 28 6 56" transform="translate(7.5 0) scale(.9)"
        fill="none" stroke={textPrimary} strokeWidth={5} strokeLinecap="round" />
    </Art>
  );
}

/** Mount Apo, palms and low roofs, quiet enough to stay behind the rider. 640 by 150. */
export function Hills() {
  const { surfaceVariant, outline } = useThemeColors();
  return (
    <Art box="0 0 640 150">
      <Path d="M0 150V108l60-26 52 18 92-70 22 14 20-10 84 66 62-24 70 30 86-50 92 60v34Z" fill={surfaceVariant} />
      <G fill={outline}>
        <Path d="M40 150v-34l22-16 22 16v34Zm70 0v-46h34v46Zm250 0v-40l26-18 26 18v40Zm66 0v-28h40v28Zm130 0v-50h30v50Z" />
        <Path d="M212 150q6-30 0-54-14-6-22 6 0-14 18-14-8-10-20-6 12-12 26 2 8-14 22-6-12 2-16 10 18-2 20 14-8-10-20-6 8 26 2 54Z" />
        <Ellipse cx={520} cy={132} rx={24} ry={20} />
      </G>
    </Art>
  );
}

export function Spark({ color = gold }: { color?: string }) {
  return (
    <Art box="-17 -19 34 38">
      <Path d="M0-15Q2-2 13 0 2 2 0 15-2 2-13 0-2-2 0-15Z" fill={color} stroke={ink} strokeWidth={3} strokeLinejoin="round" />
    </Art>
  );
}
