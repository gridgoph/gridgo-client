import Svg, { Circle, Path, Rect } from "react-native-svg";

import type { ThemePreference } from "@/hooks/useTheme";

export function AppearancePreview({ theme }: { theme: ThemePreference }) {
  return (
    <>
      {theme !== "dark" && <Landscape night={false} split={theme === "system"} />}
      {theme !== "light" && <Landscape night split={theme === "system"} />}
    </>
  );
}

// Two inks for the same landscape. The system print joins half of each
// illustration so both the sun and crescent remain visible at small sizes.
function Landscape({ night, split }: { night: boolean; split: boolean }) {
  return (
    <Svg width={split ? "50%" : "100%"} height="100%" viewBox={split ? (night ? "50 0 50 60" : "0 0 50 60") : "0 0 100 60"}
      preserveAspectRatio="none" aria-hidden pointerEvents="none">
      <Rect width={100} height={60} fill={night ? "#182541" : "#BDE6F6"} />
      {night ? (
        <>
          <Path d="M76 7a11 11 0 1 0 12 14A12 12 0 0 1 76 7" fill="#FFEDAA" />
          <Path d="m60 9 1.2 3.8L65 14l-3.8 1.2L60 19l-1.2-3.8L55 14l3.8-1.2ZM91 5l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#FFF8DF" />
          <Circle cx={34} cy={10} r={1.5} fill="white" />
          <Circle cx={14} cy={18} r={1} fill="white" />
        </>
      ) : (
        <>
          <Circle cx={24} cy={17} r={11} fill="#FFBD36" />
          <Path d="M57 17q1-6 7-5 6-10 14 0 6-1 8 5Z" fill="white" />
        </>
      )}
      <Path d="M0 36 19 23l10 5 15-11 23 16 16-8 17 10v25H0Z" fill={night ? "#415783" : "#80BFC2"} />
      <Path d="m34 25 10-8 11 8-9-3-4 2-2-2Z" fill={night ? "#B2C3DD" : "#F8FFFF"} />
      <Path d="M0 28q22-3 46 11 24-12 54-9v30H0Z" fill={night ? "#274862" : "#439D90"} />
      <Path d="M0 45Q55 34 100 45V60H0Z" fill={night ? "#163346" : "#95CF88"} />
      <Path d="M48 39C82 47 32 47 62 60H38c-18-12 41-13 10-21Z" fill={night ? "#FFCE6B" : "#FFF1AD"} />
    </Svg>
  );
}
