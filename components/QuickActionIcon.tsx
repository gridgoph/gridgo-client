import { ShopScanIcon } from "@/components/ShopScanIcon";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import type { QuickActionKey } from "@/lib/quickActions";

const ink = colors.light.actionYellowOn;
const paper = colors.light.surface;

export function QuickActionIcon({ name, disabled, size }: { name: QuickActionKey; disabled: boolean; size?: number }) {
  if (name === "scan") return <ShopScanIcon size={size ?? 38} />;
  const edge = size ?? (name === "start" ? 46 : name === "report" || name === "missions" ? 30 : 38);
  const yellow = disabled ? colors.light.outline : colors.light.actionYellow;

  return (
    <Svg width={edge} height={edge} viewBox="0 0 44 44" aria-hidden pointerEvents="none">
      <G stroke={ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill={paper}>
        {name === "start" && (
          <>
            <Path d="M11 18V4q0-2 2-2h13l7 7v9" />
            <Path d="M26 2v7h7" fill={yellow} />
            <Rect x={3} y={13} width={38} height={22} rx={6} fill={paper} />
            <Path d="M16 19v1m12-1v1m-9 1q3 4 6 0" fill="none" />
            <Path d="M9 29h26" strokeWidth={4.5} />
            <Path d="M12 29h20l-2 12H8q3-2 4-12Z" fill={yellow} />
            <Path d="M16 35h9" strokeWidth={2} />
          </>
        )}
        {name === "track" && (
          <>
            <Path d="M6 11q0-3 3-3h15q3 0 3 3v21H6Z" fill={yellow} />
            <Path d="M27 14h7l7 9v9H27Z" />
            <Path d="M32 15v8h8" fill={yellow} />
            <Path d="M12 18h9m-4-4 4 4-4 4M2 23h6m-7 4h6" fill="none" />
            <Circle cx={13} cy={33} r={5} />
            <Circle cx={34} cy={33} r={5} />
            <Path d="M13 33h.1M34 33h.1" strokeWidth={3} />
          </>
        )}
        {name === "reorder" && (
          <>
            <G transform="rotate(-8 22 22)">
              <Rect x={9} y={8} width={23} height={31} rx={3} fill={yellow} />
            </G>
            <Path d="M16 5h14l7 7v20q0 3-3 3H16q-3 0-3-3V8q0-3 3-3Z" />
            <Path d="M29 5v8h8" fill={yellow} />
            <Path d="M19 17h11m-11 5h7" />
            <Path d="M6 24v9h9" stroke={ink} strokeWidth={5} fill="none" />
            <Path d="M6 32c4-10 21-6 19 5" stroke={ink} strokeWidth={6} fill="none" />
            <Path d="M6 24v9h9M6 32c4-10 21-6 19 5" stroke={yellow} strokeWidth={2.7} fill="none" />
          </>
        )}
        {name === "quote" && (
          <>
            <G transform="rotate(8 22 22)">
              <Path d="M8 6h28v33l-7-4-7 4-7-4-7 4Z" />
              <Path d="M6 6h32" strokeWidth={4} />
              <Path d="M13 27h18m-18 5h10" strokeWidth={2} />
              <Circle cx={22} cy={16} r={9.2} fill={yellow} />
              <Path d="M20 21V11h3a3.4 3.4 0 0 1 0 6.8h-3M17 14h11m-11 2h11" fill="none" strokeWidth={1.6} />
            </G>
          </>
        )}
        {name === "chat" && (
          <>
            <Path d="M16 18q0-6 7-6h10q8 0 8 8v8q0 5-5 6l1 7-8-6h-7q-6 0-6-6Z" />
            <Path d="M3 14Q3 5 13 5h11q9 0 9 9v6q0 8-9 8h-8l-9 7 1-8q-5-2-5-8Z" fill={yellow} />
            <Path d="M11 17h.15m6.9 0h.15m6.9 0h.15" strokeWidth={4} />
          </>
        )}
        {name === "report" && (
          <>
            <Path d="M18 8q4-7 8 0l15 26q2 5-4 5H7q-6 0-4-5Z" fill={yellow} />
            <Path d="M22 16v9m0 7v.1" strokeWidth={4} />
          </>
        )}
        {name === "missions" && (
          <>
            <Path d="m13 23-6 17 9-3 5 5 3-16 3 16 5-5 7 3-7-19Z" />
            <Path d="M22 2q5 0 7 4 7-1 7 6 6 5 1 10 0 6-7 6-3 6-8 3-6 3-9-3-7 0-7-7-4-5 1-10 0-6 7-6 3-4 8-3Z" fill={yellow} />
            <Path d="m22 8 3 6 7 1-5 5 1 6-6-3-6 3 1-6-5-5 7-1Z" />
          </>
        )}
      </G>
    </Svg>
  );
}

export function QuickActionProgress({ done, total }: { done: number; total: number }) {
  const colors = useThemeColors();
  return (
    <Svg width={18} height={18} viewBox="0 0 20 20" aria-hidden>
      <Circle cx={10} cy={10} r={8} strokeWidth={3} stroke={colors.outline} fill="none" />
      <Circle
        cx={10} cy={10} r={8} strokeWidth={3} stroke={colors.ratingInk} fill="none"
        strokeDasharray={[16 * Math.PI * done / Math.max(1, total), 16 * Math.PI]}
        transform="rotate(-90 10 10)"
      />
    </Svg>
  );
}

export function QuickActionArrow({ primary }: { primary: boolean }) {
  const colors = useThemeColors();
  return (
    <Svg width={primary ? 22 : 17} height={primary ? 22 : 17} viewBox="0 0 24 24" aria-hidden>
      <Path
        d={primary ? "M4 12h16m-7-7 7 7-7 7" : "M9 5l7 7-7 7"}
        stroke={primary ? colors.actionYellowOn : colors.textMuted}
        strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" fill="none"
      />
    </Svg>
  );
}
