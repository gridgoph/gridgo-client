import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View, type LayoutRectangle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from "react-native-reanimated";

import { Sheet } from "@/components/Sheet";
import { PrintSticker } from "@/components/PrintSticker";
import { PrintTimingIcon } from "@/components/PrintTimingArt";
import { movePriority, priorityDrag, priorityLabel, type Priority, type PriorityRanking } from "@/lib/priorities";

const hints: Record<Priority, string> = {
  quality: "Ratings and print options",
  speed: "Earliest ready time",
  cost: "Lowest print price",
  distance: "Nearest delivery zone",
};

type Props = {
  order: PriorityRanking;
  disabled: boolean;
  onChange: (order: PriorityRanking) => void;
  onDragging: (active: boolean) => void;
  /** First-time setup also allows placing one rank at a time. */
  placement?: { count: number; onPlace: (priority: Priority) => void };
  /** Onboarding only: rows arrive one after another with the page, and a new rank lands with a pop. */
  entrance?: Entrance;
};

type Entrance = { position: SharedValue<number>; page: number; width: number };

const ROW_GAP = 8;
type Drag = ReturnType<typeof priorityDrag> & { gap: number };

/** Keep rows mounted while dragging so the handle keeps its touch responder.
 * Measure each one independently for wrapped labels and large system fonts. */
export function PrioritySorter({ order, disabled, onChange, onDragging, placement, entrance }: Props) {
  const frames = useRef<Partial<Record<Priority, LayoutRectangle>>>({});
  const [drag, setDrag] = useState<Drag | null>(null);
  const [choice, setChoice] = useState<Priority | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const closePicker = useCallback(() => setPickerOpen(false), []);

  function move(from: number, to: number) {
    closePicker();
    if (!disabled && from !== to) onChange(movePriority(order, from, to));
  }

  function position(from: number, dy: number): Drag {
    const rows = order.map((key) => frames.current[key]);
    return { ...priorityDrag(rows, from, dy), gap: (rows[from]?.height ?? 0) + ROW_GAP };
  }

  return (
    <View style={{ gap: ROW_GAP }}>
      {order.map((priority, index) => {
        const active = drag?.from === index;
        const shift = !drag ? 0 : active ? drag.offset
          : index > drag.from && index <= drag.to ? -drag.gap
          : index < drag.from && index >= drag.to ? drag.gap : 0;
        const rank = active ? drag.to + 1 : index + 1 + Math.sign(shift);
        const label = priorityLabel(priority);
        const open = pickerOpen && choice === priority;
        const ranked = !!drag || !placement || index < placement.count;
        function choose() {
          if (placement) {
            placement.onPlace(priority);
          } else {
            setChoice(priority);
            setPickerOpen(true);
          }
        }
        return (
          <View
            key={priority}
            testID={`priority-${priority}`}
            onLayout={({ nativeEvent }) => { frames.current[priority] = nativeEvent.layout; }}
            style={{ zIndex: active ? 1 : 0, transform: [{ translateY: shift }] }}
          >
            <Arriving entrance={entrance} index={index}>
            <View className={active ? "rounded-card border border-action-yellow bg-action-yellow-soft" : "rounded-card border border-outline bg-surface"}>
            <View className="flex-row items-center">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={placement
                  ? ranked ? "Clear this rank and the ones below it" : "Place next"
                  : `${hints[priority]}. Tap to choose a rank.`}
                accessibilityValue={{ text: ranked ? `Ranked ${rank}` : "Not ranked" }}
                accessibilityState={{ disabled: disabled || !!drag, expanded: placement ? undefined : open }}
                disabled={disabled || !!drag}
                onPress={choose}
                className="min-w-0 flex-1 flex-row items-center gap-3 py-3 pl-3 active:opacity-60"
              >
                <Landing on={!!entrance && ranked}>
                <View className={ranked
                  ? "min-h-7 min-w-7 items-center justify-center rounded-field bg-action-yellow"
                  : "min-h-7 min-w-7 items-center justify-center rounded-field border border-outline"}>
                  {ranked ? <Text className="text-body font-bold text-action-yellow-on">{rank}</Text> : null}
                </View>
                </Landing>
                {priority === "speed" ? <PrintTimingIcon answer="soon" size={34} /> :
                  <PrintSticker name={priority === "quality" ? "certificate" : priority === "cost" ? "wallet" : "pin"} size={34} />}
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-body-lg font-bold text-text-primary">{label}</Text>
                  <Text className="text-caption text-text-secondary">{hints[priority]}</Text>
                </View>
              </Pressable>
              <DragHandle
                priority={priority}
                disabled={disabled}
                onDrag={(dy) => {
                  onDragging(true);
                  setDrag(position(index, dy));
                }}
                onEnd={(dy) => {
                  setDrag(null);
                  onDragging(false);
                  if (dy == null) return;
                  if (Math.abs(dy) < 4) choose();
                  else move(index, position(index, dy).to);
                }}
              />
            </View>
            </View>
            </Arriving>
          </View>
        );
      })}
      {choice ? (
        <Sheet open={pickerOpen} onClose={closePicker} title={`Rank ${priorityLabel(choice)}`}>
          <View className="gap-3 px-4 py-4">
            <Text className="text-body text-text-secondary">1 is your highest priority.</Text>
            <View className="flex-row gap-2">
              {order.map((priority, target) => {
                const selected = priority === choice;
                return (
                  <Pressable
                    key={target}
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${priorityLabel(choice)} to position ${target + 1}`}
                    accessibilityState={{ selected, disabled }}
                    disabled={disabled}
                    onPress={() => move(order.indexOf(choice), target)}
                    className={selected
                      ? "gg-touch min-h-14 flex-1 items-center justify-center rounded-field bg-action-yellow"
                      : "gg-touch min-h-14 flex-1 items-center justify-center rounded-field bg-surface-variant active:opacity-60"}
                  >
                    <Text className={selected ? "text-h3 text-action-yellow-on" : "text-h3 text-text-primary"}>
                      {target + 1}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

/** Each row trails the one above it by a little, both ways. */
function Arriving({ entrance, index, children }: { entrance?: Entrance; index: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    if (!entrance) return {};
    const offset = entrance.position.get() - entrance.page;
    return { transform: [{ translateX: -offset * entrance.width * 0.22 * (index + 1) }, { rotate: `${-offset * (index + 1) * 2}deg` }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Landing({ on, children }: { on: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current && !reduced) {
      pop.set(withSequence(withTiming(1.45, { duration: 90 }), withSpring(1, { damping: 8, stiffness: 220 })));
    }
    was.current = on;
  }, [on, reduced, pop]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Claim touches on the handle before a parent scroll view starts moving.
 * Keep one native handler throughout a drag, including when its row moves. */
function DragHandle({ priority, disabled, onDrag, onEnd }: {
  priority: Priority;
  disabled: boolean;
  onDrag: (dy: number) => void;
  onEnd: (dy: number | null) => void;
}) {
  const drag = Gesture.Pan()
    .withTestId(`drag-${priority}`)
    .enabled(!disabled)
    .runOnJS(true)
    .minDistance(0)
    .shouldCancelWhenOutside(false)
    .onStart(() => onDrag(0))
    .onUpdate(({ translationY }) => onDrag(translationY))
    .onFinalize(({ translationY }, success) => onEnd(success ? translationY : null));

  return (
    <GestureDetector gesture={drag}>
      <View testID={`drag-${priority}`} aria-hidden className="w-12 items-center justify-center gap-1 self-stretch">
        <View className="h-0.5 w-4 rounded-full bg-text-secondary" />
        <View className="h-0.5 w-4 rounded-full bg-text-secondary" />
      </View>
    </GestureDetector>
  );
}
