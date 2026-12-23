import { useState, type ReactNode } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import Svg, { Line } from "react-native-svg";

import { useThemeColors } from "@/hooks/useTheme";

const NOTCH = 16;

/** Keep the ticket intact when a larger stub would crowd out the offer or its controls. */
export function TicketPaper({ amount, unit, icon, live = true, notchColor, children }: {
  amount: string | null;
  unit: string | null;
  icon?: ReactNode;
  live?: boolean;
  notchColor: string;
  children: ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [available, setAvailable] = useState<number>();
  const [tear, setTear] = useState(0);
  const stub = Math.max(96, 32 + (amount?.length ?? 0) * 17 * fontScale);
  const stacked = fontScale > 1.25 || (available ?? width - 32) < stub + 190 * fontScale;
  return (
    <View className="overflow-hidden" onLayout={(event) => setAvailable(event.nativeEvent.layout.width)}>
      <View className={stacked ? "" : "flex-row"}>
        <View
          onLayout={(event) => {
            const layout = event.nativeEvent.layout;
            setTear(stacked ? layout.height : layout.width);
          }}
          aria-hidden
          className={`min-w-24 items-center justify-center px-4 ${stacked ? "flex-row flex-wrap gap-2 py-3" : "py-5"} ${live ? "bg-surface-variant" : "bg-surface"}`}
        >
          {amount ? (
            <Text
              className={`shrink text-h1 font-bold ${live ? "text-text-primary" : "text-text-muted"}`}
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {amount}
            </Text>
          ) : icon}
          {unit && (amount || stacked) ? (
            <Text className="shrink text-center text-caption text-text-secondary">{unit}</Text>
          ) : null}
        </View>

        {stacked ? <View aria-hidden className="border-t border-dashed border-outline" /> : <Perforation />}
        <View className={`min-w-0 gap-3 p-4 ${stacked ? "" : "flex-1"}`}>{children}</View>
      </View>

      {/* The two half-circle bites where the stub tears off. */}
      {tear > 0 && stacked ? (
        <>
          <Notch left={-NOTCH / 2} top={tear - NOTCH / 2} color={notchColor} />
          <Notch right={-NOTCH / 2} top={tear - NOTCH / 2} color={notchColor} />
        </>
      ) : tear > 0 ? (
        <>
          <Notch left={tear - NOTCH / 2} top={-NOTCH / 2} color={notchColor} />
          <Notch left={tear - NOTCH / 2} bottom={-NOTCH / 2} color={notchColor} />
        </>
      ) : null}
    </View>
  );
}

/**
 * The tear line between stub and body.
 *
 * The line is absolutely placed so it takes the row's height and never gives
 * the row one. In flow, a percentage-tall Svg has nothing to be a percentage
 * of, and on Android it measured itself against the screen: one voucher became
 * a card running to the bottom of the page.
 */
function Perforation() {
  const colors = useThemeColors();
  return (
    <View className="w-px self-stretch" aria-hidden>
      <Svg width={2} height="100%" style={{ position: "absolute", top: 0, bottom: 0, left: 0 }}>
        <Line
          x1={1}
          y1={10}
          x2={1}
          y2="100%"
          stroke={colors.outline}
          strokeWidth={1.5}
          strokeDasharray="2 5"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

function Notch({ left, right, top, bottom, color }: { left?: number; right?: number; top?: number; bottom?: number; color: string }) {
  return (
    <View
      pointerEvents="none"
      aria-hidden
      className="absolute rounded-pill border border-outline"
      style={{ left, right, top, bottom, width: NOTCH, height: NOTCH, backgroundColor: color }}
    />
  );
}
