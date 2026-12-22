import { Component, useRef, useState } from "react";
import { PanResponder, Pressable, Text, View, type LayoutRectangle } from "react-native";

import { PrintSticker } from "@/components/PrintSticker";
import { PrintTimingIcon } from "@/components/PrintTimingArt";
import { movePriority, priorityLabel, type Priority, type PriorityRanking } from "@/lib/priorities";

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
};

type Drag = { from: number; to: number; offset: number; gap: number };

/** Keep rows mounted while dragging so the handle keeps its touch responder.
 * Measure each one independently for wrapped labels and large system fonts. */
export function PrioritySorter({ order, disabled, onChange, onDragging, placement }: Props) {
  const frames = useRef<Partial<Record<Priority, LayoutRectangle>>>({});
  const [drag, setDrag] = useState<Drag | null>(null);
  const [choosing, setChoosing] = useState<Priority | null>(null);

  function move(from: number, to: number) {
    setChoosing(null);
    if (!disabled && from !== to) onChange(movePriority(order, from, to));
  }

  function position(from: number, dy: number): Drag {
    const rows = order.map((key) => frames.current[key]);
    const origin = rows[from];
    const first = rows[0];
    const last = rows[rows.length - 1];
    if (!origin || !first || !last) return { from, to: from, offset: 0, gap: 0 };
    const offset = Math.max(first.y - origin.y, Math.min(dy, last.y + last.height - origin.y - origin.height));
    const center = origin.y + origin.height / 2 + offset;
    const to = rows.filter((row, i) => i !== from && row && row.y + row.height / 2 < center).length;
    return { from, to, offset, gap: origin.height + 8 };
  }

  return (
    <View style={{ gap: 8 }}>
      {order.map((priority, index) => {
        const active = drag?.from === index;
        const shift = !drag ? 0 : active ? drag.offset
          : index > drag.from && index <= drag.to ? -drag.gap
          : index < drag.from && index >= drag.to ? drag.gap : 0;
        const rank = active ? drag.to + 1 : index + 1 + Math.sign(shift);
        const label = priorityLabel(priority);
        const open = choosing === priority;
        const ranked = !!drag || !placement || index < placement.count;
        const choose = () => placement ? placement.onPlace(priority) : setChoosing(open ? null : priority);
        return (
          <View
            key={priority}
            onLayout={({ nativeEvent }) => { frames.current[priority] = nativeEvent.layout; }}
            style={{ zIndex: active ? 1 : 0, transform: [{ translateY: shift }] }}
            className={active ? "rounded-card border border-action-yellow bg-action-yellow-soft" : "rounded-card border border-outline bg-surface"}
          >
            <View className="flex-row items-center">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={placement
                  ? ranked ? "Clear this rank and the ones below it" : "Place next"
                  : `${hints[priority]}. Tap to choose a rank.`}
                accessibilityValue={{ text: ranked ? `Ranked ${rank}` : "Not ranked" }}
                accessibilityState={{ disabled, expanded: open }}
                disabled={disabled || !!drag}
                onPress={choose}
                className="min-w-0 flex-1 flex-row items-center gap-3 py-3 pl-3 active:opacity-60"
              >
                <View className={ranked
                  ? "min-h-7 min-w-7 items-center justify-center rounded-field bg-action-yellow"
                  : "min-h-7 min-w-7 items-center justify-center rounded-field border border-outline"}>
                  {ranked ? <Text className="text-body font-bold text-action-yellow-on">{rank}</Text> : null}
                </View>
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
            {open ? (
              <View className="flex-row gap-2 px-3 pb-3">
                {order.map((_, target) => (
                  <Pressable
                    key={target}
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${label} to position ${target + 1}`}
                    accessibilityState={{ selected: target === index, disabled }}
                    disabled={disabled}
                    onPress={() => move(index, target)}
                    className={target === index
                      ? "gg-touch flex-1 items-center justify-center rounded-field bg-accent"
                      : "gg-touch flex-1 items-center justify-center rounded-field bg-surface-variant active:opacity-60"}
                  >
                    <Text className={target === index ? "text-body font-bold text-accent-on" : "text-body font-bold text-text-primary"}>{target + 1}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** PanResponder keeps gesture history between events. Keep one per handle
 * and read the current layout and callbacks even after the list reorders. */
class DragHandle extends Component<{
  priority: Priority;
  disabled: boolean;
  onDrag: (dy: number) => void;
  onEnd: (dy: number | null) => void;
}> {
  private handle = PanResponder.create({
    onStartShouldSetPanResponder: () => !this.props.disabled,
    onPanResponderGrant: () => this.props.onDrag(0),
    onPanResponderMove: (_, gesture) => this.props.onDrag(gesture.dy),
    onPanResponderRelease: (_, gesture) => this.props.onEnd(gesture.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderTerminate: () => this.props.onEnd(null),
  });

  render() {
    return (
      <View {...this.handle.panHandlers} testID={`drag-${this.props.priority}`} aria-hidden className="w-12 items-center justify-center gap-1 self-stretch">
        <View className="h-0.5 w-4 rounded-full bg-text-secondary" />
        <View className="h-0.5 w-4 rounded-full bg-text-secondary" />
      </View>
    );
  }
}
