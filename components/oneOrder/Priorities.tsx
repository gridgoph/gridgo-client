import { useMemo, useState } from "react";
import { Menu } from "lucide-react-native";
import { PanResponder, Pressable, ScrollView, Text, View } from "react-native";
import { Action, ErrorLine } from "@/components/orderFlow/Common";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import { reorder } from "@/lib/onePrinter";
import { isCompleteRanking, type PriorityRanking } from "@/lib/priorities";
import { usePriorities } from "@/store/priorities";

const labels = {
  speed: ["Ready on time", "Can make your date or sooner"],
  distance: ["Closest", "Less travel or a lower delivery fee"],
  quality: ["Best quality", "Ratings and repeat orders"],
  cost: ["Lowest price", "Cheapest estimate first"],
};

export function Priorities({ ranking, close, saved }: { ranking: PriorityRanking; close: () => void; saved: () => void }) {
  const c = useThemeColors();
  const [order, set] = useState([...ranking]);
  const [drag, setDrag] = useState<{ index: number; dy: number } | null>(null);
  const [heights, measure] = useState<Record<number, number>>({});
  const { saving, save, saveError } = usePriorities();
  // A drag must keep its responder across every movement render.
  const pans = useMemo(() => ranking.map((_, i) => PanResponder.create({
    onStartShouldSetPanResponder: () => !saving,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => setDrag({ index: i, dy: g.dy }),
    onPanResponderRelease: (_, g) => {
      setDrag(null);
      const to = i + Math.round(g.dy / ((heights[i] || 52) + 8));
      set(current => reorder(current, i, to));
    },
    onPanResponderTerminate: () => setDrag(null),
  })), [ranking, saving, heights]);
  return (
    <Sheet open onClose={close} header="plain" maxHeightRatio={0.9} title="Your priorities"
      subtitle="Drag to order what matters most. GRIDGO picks the shop that fits best.">
      <ScrollView scrollEnabled={!drag} contentContainerStyle={{ padding: 16, gap: 8 }}>
        {order.map((key,i) => {
          const move = (to: number) => { if (!saving) set(reorder(order, i, to)); };
          const pan = pans[i];
          return (
            <View key={key}
              onLayout={e => {
                const height = e.nativeEvent.layout.height;
                measure(old => old[i] === height ? old : { ...old, [i]: height });
              }}
              className="flex-row items-center gap-3 rounded-card bg-surface-variant pl-3"
              style={drag?.index === i ? { transform: [{ translateY: drag.dy }], zIndex: 1 } : undefined}>
              <Pressable accessibilityRole="adjustable" accessibilityLabel={labels[key].join(". ")}
                accessibilityValue={{ min: 1, max: 4, now: i + 1 }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
                onAccessibilityAction={e => move(i + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
                onPress={() => move(i === 0 ? 1 : i - 1)} accessibilityHint={i ? "Tap to move up." : "Tap to move down."}
                className="min-h-12 flex-1 flex-row items-center gap-3">
                <View className={i ? "h-7 w-7 items-center justify-center rounded-pill bg-surface-high" : "h-7 w-7 items-center justify-center rounded-pill bg-action-yellow"}>
                  <Text className={i ? "text-body font-bold text-text-primary" : "text-body font-bold text-action-yellow-on"}>{i+1}</Text>
                </View>
                <View className="flex-1 py-2">
                  <Text className="text-body font-bold text-text-primary">{labels[key][0]}</Text>
                  <Text className="text-caption text-text-secondary">{labels[key][1]}</Text>
                </View>
              </Pressable>
              <View {...pan.panHandlers} className="h-12 w-12 items-center justify-center"><Menu size={18} color={c.textSecondary} /></View>
            </View>
          );
        })}
        <ErrorLine text={saveError ?? ""} />
        <Action title="Save and update my pick" disabled={saving} onPress={async () => {
          if (isCompleteRanking(order) && await save(order)) saved();
        }} />
      </ScrollView>
    </Sheet>
  );
}
