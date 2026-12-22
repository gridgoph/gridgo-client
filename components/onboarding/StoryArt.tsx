import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { colors } from "@/constants/theme";
import type { OnboardingStepId } from "@/data/onboarding";
import { useThemeColors } from "@/hooks/useTheme";

// Flat ink, paper and three spot colours shared by the five prints.
const { actionYellow: gold, actionYellowOn: ink, surface: paper } = colors.light;
const mint = "#85DCC1";
const sky = "#A7D8FF";
const coral = "#FF856C";
const deep = "#295849";

export type Scene = Exclude<OnboardingStepId, "ranking">;

function Star({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <Path transform={`translate(${x} ${y}) scale(${scale})`}
      d="M0-15Q2-2 13 0Q2 2 0 15Q-2 2-13 0Q-2-2 0-15Z" fill={gold} strokeWidth={2.5} />
  );
}

export function StoryArt({ scene }: { scene: Scene }) {
  const theme = useThemeColors();
  return (
    <Svg viewBox="0 0 320 276" width="100%" height="100%">
      <G stroke={ink} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" fill={paper}>
        {scene === "tracking" && (
          <>
            <Path d="M51 129l70-21 79 22 64-27 37 111-88 31-97-24-99 26Z" fill={ink} />
            <Path d="M53 120l68-21 79 22 64-27 35 110-86 31-97-24-96 26Z" />
            <Path d="M61 128l60-18 79 21 57-23 29 90-74 26-96-23-81 22Z" fill={mint} stroke="none" />
            <Path d="M61 128l60-18-2 39-68 9ZM145 170l52-9 10 62-39-10ZM230 119l27-11 16 48-34 1Z" fill={sky} stroke="none" />
            <Path d="m53 157 66-12 46 31 105-32m-191-20-9 32 25 49m55-81-21 77m89-76 29 84" stroke={paper} strokeWidth={10} strokeLinecap="butt" fill="none" />
            <Path d="M121 100l-5 111m84-90 13 114" strokeWidth={2.5} opacity={0.4} />
            <Path d="M77 185q45-45 81 0t72-26" strokeDasharray="6 9" strokeWidth={4} fill="none" />
            <Ellipse cx={77} cy={185} rx={13} ry={6} fill={paper} />
            <Path d="M77 182s-28-30-28-48a28 28 0 1 1 56 0q0 17-28 48Z" fill={coral} />
            <Circle cx={77} cy={134} r={10} />
            <Path d="M231 158q-33-36-33-58a33 33 0 1 1 66 0q0 22-33 58Z" fill={gold} />
            <Path d="m217 99 10 10 18-19" strokeWidth={6} fill="none" />
            <Star x={289} y={72} scale={0.7} />

          </>
        )}
        {scene === "notifications" && (
          <>
            <G transform="rotate(-10 160 135)">
              <Circle cx={160} cy={54} r={18} fill={gold} />
              <Circle cx={160} cy={200} r={31} fill={coral} />
              <Path d="M89 147V125a71 71 0 1 1 142 0v22q0 26 19 39c15 10 8 24-5 24H75q-24-3-5-24 19-13 19-39Z" fill={gold} />
              <Path d="M113 121q0-28 28-38" fill="none" stroke={paper} strokeWidth={10} />
              <Path d="M67 201h186" />
              <Path d="M75 67Q51 88 53 120M52 53Q25 77 28 104M245 67q24 21 22 53m1-67q27 24 24 51" stroke={theme.textPrimary} fill="none" strokeWidth={5} />
            </G>
            <Star x={77} y={231} />
            <Star x={239} y={33} scale={0.8} />
          </>
        )}
        {scene === "escrow" && (
          <>
            <G transform="rotate(-7 160 150)">
              <Rect x={52} y={79} width={210} height={146} rx={21} fill={ink} />
              <G transform="rotate(-11 150 90)">
                <Rect x={78} y={44} width={168} height={103} rx={10} fill={mint} />
                <Circle cx={162} cy={95} r={33} fill={paper} />
                <Path d="M154 110V74h12a12 12 0 1 1 0 24h-12m-6-15h34m-34 7h34" fill="none" strokeWidth={3.5} />
                <Path d="M91 64h13m115 0h13" />
              </G>
              <Rect x={81} y={94} width={174} height={70} rx={10} fill={coral} />
            </G>
            <G transform="rotate(-7 160 150)">
              <Rect x={52} y={108} width={210} height={120} rx={20} fill={gold} />
              <Path d="M268 146h-36a19 19 0 1 0 0 38h36Z" fill={paper} />
              <Circle cx={232} cy={165} r={5} fill={ink} />
              <Path d="m120 128 35 13v25q0 25-35 41-35-16-35-41v-25Z" fill={mint} />
              <Path d="m104 164 12 12 20-22" strokeWidth={7} fill="none" />
            </G>
            <Star x={40} y={96} />
            <Star x={275} y={50} scale={0.7} />
          </>
        )}
        {scene === "quality" && (
          <>
            <G transform="rotate(-6 160 137)">
              <Rect x={57} y={53} width={212} height={194} rx={10} fill={ink} />
              <Rect x={53} y={45} width={212} height={194} rx={10} />
              <Path d="M70 62h178v142H70Z" fill={sky} />
              <Circle cx={177} cy={108} r={29} fill={gold} />
              <Path d="m70 156 54-44 73 57 51-23v58H70Z" fill={mint} />
              <Path d="M70 185q44-44 95-21t83-15v55H70Z" fill={deep} />
              <Path d="M103 204q14-26 56-23t31-10" stroke={gold} strokeWidth={9} fill="none" strokeLinecap="butt" />
              <Path d="M70 204h178" />
              {[sky, coral, gold, ink].map((color, i) => <Circle key={color} cx={76+i*16} cy={221} r={5} stroke="none" fill={color} />)}
              <Path d="M246 25h39v36M33 222v35h35" stroke={theme.textPrimary} fill="none" />
            </G>


          </>
        )}
        {scene === "scheduling" && (
          <>
            <G transform="rotate(-6 160 138)">
              <Path d="M88 106V38q0-8 8-8h106l27 27v49" />
              <Path d="M202 30v27h27" fill={gold} />
              <Path d="M109 53h59m-59 15h38" />
              <Rect x={44} y={86} width={230} height={106} rx={22} fill={ink} />
              <Rect x={44} y={79} width={230} height={104} rx={22} fill={gold} />
              <Path d="M65 100h24" strokeWidth={7} />
              <Path d="M216 100h17" stroke={paper} strokeWidth={9} />
              <Rect x={66} y={131} width={186} height={19} rx={9} fill={ink} />
              <Path d="M86 141h146l-11 84q-2 15-17 15H55q14-7 17-22Z" />
              <Path d="M99 153h117l-10 66H87Z" fill={sky} />
              <Circle cx={178} cy={174} r={13} fill={gold} strokeWidth={3} />
              <Path d="m87 219 3-17 35-29 47 31 37-16-3 31Z" fill={mint} />
              <Path d="M89 211q27-18 58-7t61-6l-2 21H87Z" fill={deep} />
            </G>
            <Star x={40} y={60} />
            <Star x={282} y={44} scale={0.7} />
          </>
        )}
      </G>
    </Svg>
  );
}
