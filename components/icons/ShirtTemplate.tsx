import Svg, { G, Path } from "react-native-svg";

import { colors } from "@/constants/theme";

/** Neutral garment for a size-independent artwork placement preview. */
export function ShirtTemplate() {
  const { surface, outline, surfaceVariant } = colors.light;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 240 224" aria-hidden pointerEvents="none">
      <G stroke={outline} strokeWidth={1.6} strokeLinejoin="round" fill={surface}>
        <Path d="M84 8q36 11 72 0l49 18 31 55-38 20-13-20 4 133q-69 7-138 0l4-133-13 20L4 81l31-55Z" />
        <Path d="M84 8q36 11 72 0c-10 39-62 39-72 0Z" fill={surfaceVariant} />
        <Path d="M76 11c14 44 74 44 88 0M35 26q20 20 20 55m130 0q0-35 20-55M8 74l38 20m148 0 38-20M52 204q68 7 136 0" fill="none" />
      </G>
    </Svg>
  );
}
