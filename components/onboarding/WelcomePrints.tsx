import { useEffect, useState } from "react";
import { useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue,
} from "react-native-reanimated";

import { gold, PrintArt } from "./art";
import { Piece, Tag, tagFits, useTrack } from "./motion";
import { PrintSticker } from "@/components/PrintSticker";
import { useScreenFocused } from "@/hooks/useScreenFocused";
import type { PrintKind } from "@/lib/firstPrint";

const PRINTS: readonly { kind: PrintKind; name: string }[] = [
  { kind: "sticker", name: "Stickers" },
  { kind: "tarp", name: "Tarpaulin" },
  { kind: "document", name: "Documents" },
  { kind: "shirt", name: "Shirts" },
];
const COUNT = PRINTS.length;
const HOLD_MS = 2300;
const DEAL_MS = 760;

/** Resting places, front to back, then the front one again off to the side as it leaves. */
const SLOTS = {
  x: [0, 74, -76, 6],
  y: [14, -34, -26, -78],
  turn: [-4, 11, -12, 3],
  scale: [1, 0.66, 0.62, 0.5],
};

/** A stack of prints on the lit dot. Every few seconds the front one goes to the back. */
export function WelcomePrints() {
  const reduced = useReducedMotion();
  const focused = useScreenFocused();
  const { fontScale } = useWindowDimensions();
  const [box, setBox] = useState({ width: 0, height: 0 });
  /** How many have been dealt. The stacking order follows it halfway through a deal. */
  const [dealt, setDealt] = useState(0);
  const [front, setFront] = useState(0);
  const [tags, setTags] = useState({ shops: 0, door: 0 });
  const turn = useSharedValue(0);
  const idle = useSharedValue(0);
  const unit = Math.min(box.width / 268, box.height / 252, 2);
  const tagged = tagFits(unit, fontScale);

  useEffect(() => {
    if (reduced || !focused) return;
    const timer = setTimeout(() => setDealt((count) => count + 1), HOLD_MS + (dealt ? DEAL_MS : 0));
    return () => clearTimeout(timer);
  }, [dealt, reduced, focused]);

  useEffect(() => {
    if (!dealt) return;
    turn.set(withTiming(dealt, { duration: DEAL_MS, easing: Easing.inOut(Easing.cubic) }));
    const timer = setTimeout(() => setFront(dealt), DEAL_MS * 0.5);
    return () => clearTimeout(timer);
  }, [dealt, turn]);

  useEffect(() => {
    if (reduced || !focused) return;
    idle.set(withRepeat(withTiming(1, { duration: 4600, easing: Easing.linear }), -1, false));
    return () => {
      cancelAnimation(idle);
      idle.set(0);
    };
  }, [idle, reduced, focused]);
  // Side by side under the stack, or apart when the text is too wide for that.
  const apart = (tags.shops + tags.door) / 2 > 142 * unit;
  const shopsY = apart ? -100 : 96;
  const shops = useTrack(turn, unit, { at: [0, 1], x: [-74, -74], y: [shopsY, shopsY], turn: [-5, -5] }, { idle, y: 3, turn: 1.5 });
  const delivered = useTrack(turn, unit, { at: [0, 1], x: [72, 72], y: [108, 108], turn: [4, 4] }, { idle, y: 3, turn: 1.5, phase: 0.4 });

  function onLayout({ nativeEvent: { layout } }: LayoutChangeEvent) {
    setBox({ width: layout.width, height: layout.height });
  }

  return (
    <View style={{ flex: 1 }} onLayout={onLayout} aria-hidden pointerEvents="none">
      {box.height > 0 ? (
        <>
          <Piece unit={unit} width={226} height={226}>
            <View style={{ flex: 1, borderRadius: 999, backgroundColor: gold }} />
          </Piece>
          {PRINTS.map((print, index) => (
            <Card key={print.kind} index={index} turn={turn} unit={unit} kind={print.kind} name={print.name}
              named={tagged} zIndex={COUNT - ((index - front) % COUNT + COUNT) % COUNT} />
          ))}
          {tagged ? (
            <>
              <Piece unit={unit} width={180} height={36} style={[{ zIndex: COUNT + 1 }, shops]}>
                <Tag onWidth={(shops) => setTags((current) => ({ ...current, shops }))} icon={<PrintSticker name="building" size={20} />}>Local shops</Tag>
              </Piece>
              <Piece unit={unit} width={180} height={36} style={[{ zIndex: COUNT + 1 }, delivered]}>
                <Tag onWidth={(door) => setTags((current) => ({ ...current, door }))} icon={<PrintSticker name="pin" size={20} />}>To your door</Tag>
              </Piece>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function Card({ index, turn, unit, kind, name, named, zIndex }: {
  index: number; turn: SharedValue<number>; unit: number; kind: PrintKind; name: string; named: boolean; zIndex: number;
}) {
  const style = useAnimatedStyle(() => {
    const slot = (((index - turn.get()) % COUNT) + COUNT) % COUNT;
    const from = Math.floor(slot);
    const mix = slot - from;
    // Between the last place and the first is the way out: a wide swing left, clear of the stack.
    const swing = from === COUNT - 1 ? Math.sin(mix * Math.PI) : 0;
    const read = (values: number[]) => values[from] + (values[(from + 1) % COUNT] - values[from]) * mix;
    return {
      transform: [
        { translateX: (read(SLOTS.x) - swing * 190) * unit },
        { translateY: (read(SLOTS.y) + swing * 12) * unit },
        { rotate: `${read(SLOTS.turn) - swing * 26}deg` },
        { scale: read(SLOTS.scale) },
      ],
    };
  });
  const tag = useAnimatedStyle(() => {
    const slot = (((index - turn.get()) % COUNT) + COUNT) % COUNT;
    const near = Math.max(0, 1 - Math.min(slot, COUNT - slot) * 2.5);
    return { opacity: near, transform: [{ translateX: 66 * unit }, { translateY: -66 * unit }, { rotate: "9deg" }, { scale: 0.6 + near * 0.4 }] };
  });
  return (
    <Piece unit={unit} width={176} height={176} style={[{ zIndex }, style]}>
      <PrintArt kind={kind} />
      {named ? <Piece unit={unit} width={150} height={36} style={tag}><Tag tone="ink">{name}</Tag></Piece> : null}
    </Piece>
  );
}
