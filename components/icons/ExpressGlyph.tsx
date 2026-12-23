import { View } from "react-native";

import { fileViewer } from "@/constants/theme";
import type { ExpressPlanType, ExpressPrint } from "@/lib/express";

/** A page with its picture placed the way the layout places it. */
export function ExpressLayoutGlyph({ layout, color }: { layout: ExpressPrint["layout"]; color: string }) {
  const inner =
    layout === "fit_to_paper"
      ? { left: 2, top: 2, width: 10, height: 16 }
      : layout === "actual_size_centered"
        ? { left: 3.5, top: 6, width: 7, height: 8 }
        : { left: 1.5, top: 1.5, width: 7, height: 8 };
  return (
    <View style={{ width: 16, height: 22, borderWidth: 1.5, borderColor: color, borderRadius: 2 }}>
      <View style={{ position: "absolute", ...inner, backgroundColor: color, opacity: 0.55, borderRadius: 1 }} />
    </View>
  );
}

/** A plan's page: white with ink lines, ink lines in blue, or blue paper. */
export function PlanGlyph({ type, color }: { type: ExpressPlanType; color: string }) {
  const blue = type !== "whiteprint";
  return (
    <View
      style={{
        width: 16,
        height: 21,
        borderWidth: 1.5,
        borderColor: blue ? fileViewer.blueInk : color,
        borderRadius: 2,
        backgroundColor: type === "blue_paper" ? fileViewer.bluePaper : "transparent",
        padding: 2.5,
        gap: 2,
        justifyContent: "center",
      }}
    >
      {[1, 0.8, 1].map((share, index) => (
        <View key={index} style={{ height: 1.5, width: `${share * 100}%`, backgroundColor: blue ? fileViewer.blueInk : color }} />
      ))}
    </View>
  );
}
