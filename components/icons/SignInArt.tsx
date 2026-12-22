import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";

/** A smiling print emerging from its mailer. */
export function SignInArt({ height = 78 }: { height?: number }) {
  const ink = colors.light.actionYellowOn;
  const yellow = colors.light.actionYellow;
  return (
    <Svg aria-hidden width={height * 1.5} height={height} viewBox="0 0 135 90">
      <G transform="rotate(-8 67 45)" stroke={ink} strokeWidth={3.6} strokeLinejoin="round" strokeLinecap="round">
        <Path d="M25 32 62 9Q67 5 72 9L109 32V73Q109 80 102 80H32Q25 80 25 73Z" fill={yellow} />
        <Rect x={36} y={9} width={62} height={60} rx={6} fill="#fff" />
        <Circle cx={57} cy={27} r={2.8} fill={ink} stroke="none" />
        <Circle cx={77} cy={27} r={2.8} fill={ink} stroke="none" />
        <Path d="M60 35Q67 43 74 35" fill="none" />
        <Path d="M25 32 67 60 109 32V73Q109 80 102 80H32Q25 80 25 73Z" fill={yellow} />
        <Path d="M27 77 60 55Q67 50 74 55L107 77" fill={yellow} />
      </G>
      <Path d="M14 30 6 26M23 20 19 11M118 54l9 2M115 64l7 6" stroke={yellow} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  );
}
