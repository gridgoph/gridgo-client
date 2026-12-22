import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";

/** Davao at day and night, with room on both sides for the camera to pan. */
export function Skyline() {
  const night = useThemeName() === "dark";
  const { canvas } = useThemeColors();
  const ridge = night ? "#194056" : "#8ECFCF";
  const shore = night ? "#102733" : "#4AA9A1";
  return (
    <Svg width="100%" height="100%" viewBox="0 0 460 300" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={canvas} />
          <Stop offset="0.45" stopColor={night ? "#14213F" : "#B8E5FF"} />
          <Stop offset="0.83" stopColor={night ? "#4A548C" : "#FFF1BD"} />
        </LinearGradient>
        <LinearGradient id="mist" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={canvas} stopOpacity="0" />
          <Stop offset="1" stopColor={canvas} />
        </LinearGradient>
      </Defs>
      <Rect width={460} height={300} fill="url(#sky)" />
      <Path d="M0 179 52 131l28 16 88-67 35 27 15-5 105 66 67-42 70 42v100H0Z" fill={ridge} opacity={0.6} />
      <Path d="m0 166 64 21 74-37 116 52 67-34 33 7 74-39 32 21v127H0Z" fill={ridge} />
      <G fill="white" opacity={night ? 0.12 : 0.85}>
        <Path d="M40 101q0-10 13-10 5-19 24-12 10-11 23 8 18-2 19 14Z" />
        <Path d="M283 119q2-14 19-13 6-20 28-15 15 2 17 15 14 1 15 13Z" />
        <Path d="M358 73q2-9 12-9 9-21 30 1 12-2 14 8Z" />
      </G>
      <Path d="M0 212h20v-25h25v14h9v-44h22v33h9v-15h16v27h10v-11h22v24h142v-12h14v-25h33v18h12v-44h26v54h12v-33h24v-20h12v-8h14v51h38v99H0Z" fill={shore} />
      <Path d="M59 165h3m5 0h3m-11 8h3m5 0h3m270-12h4m4 0h5m-13 9h4m4 0h5m-13 9h4m4 0h5m28 6h7m-7 9h7M90 184h6" stroke={night ? "#FFDB86" : "#F9FFFF"} strokeWidth={4} opacity={0.7} />
      <Path d="M0 221q85-14 180 3t280-3v79H0Z" fill={night ? "#081720" : "#86D6C0"} />
      <Rect y={220} width={460} height={80} fill="url(#mist)" />
    </Svg>
  );
}

export function Orbit() {
  const night = useThemeName() === "dark";
  return (
    <Svg viewBox="0 0 60 60" width={60} height={60}>
      <Circle cx={30} cy={30} r={29} fill="#FFDC60" opacity={0.15} />
      {night ? <Path d="M34 9a21 21 0 1 0 17 26Q27 37 34 9" fill="#FFF3C2" /> :
        <Circle cx={30} cy={30} r={21} fill="#FFD359" />}
    </Svg>
  );
}
