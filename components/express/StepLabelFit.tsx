import { useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";

import { stepLabelScale } from "@/lib/acceptFirst";

/**
 * Files · Preview · Printer · Pay shrink together, never one cut short: at text
 * 2.0 on a 360pt phone "Preview" read "Previe…" (Android QA, 18 Dec). Measure a
 * step's column with `onRoom`, render `StepLabelMeasurer` once, and give every
 * label `style`. At ordinary sizes nothing changes.
 */
export function useStepLabelFit(labels: readonly string[]) {
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState<Record<string, number>>({});
  const scale = stepLabelScale(
    room,
    labels.map((label) => natural[label] ?? 0),
  );
  return {
    style: scale < 1 ? { fontSize: 12 * scale } : undefined,
    onRoom: (event: LayoutChangeEvent) => setRoom(Math.floor(event.nativeEvent.layout.width)),
    onNatural: (label: string) => (event: LayoutChangeEvent) => {
      const width = Math.ceil(event.nativeEvent.layout.width);
      setNatural((widths) => (widths[label] === width ? widths : { ...widths, [label]: width }));
    },
  };
}

/**
 * Unconstrained copies of the labels, never seen: their widths are what the
 * labels need at full size. The zero-size clip keeps them out of the page width.
 */
export function StepLabelMeasurer({
  labels,
  classFor,
  onNatural,
}: {
  labels: readonly string[];
  classFor: (label: string) => string;
  onNatural: (label: string) => (event: LayoutChangeEvent) => void;
}) {
  return (
    <View pointerEvents="none" aria-hidden style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden" }}>
      <View style={{ position: "absolute", left: 0, top: 0, width: 2000, opacity: 0, alignItems: "flex-start" }}>
        {labels.map((label) => (
          <Text key={label} className={classFor(label)} onLayout={onNatural(label)}>
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}
