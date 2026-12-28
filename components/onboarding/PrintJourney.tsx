import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue,
  withRepeat, withSequence, withTiming, type SharedValue,
} from "react-native-reanimated";

import {
  Bell, CheckBadge, coral, CropMarks, FrontDoor, gold, Hills, Loupe, MailerBack, MailerFront, mint, paper,
  PrintArt, QrSlip, RingLines, Scooter, Spark, Wheel,
} from "./art";
import { Piece, Tag, tagFits, useTrack, type Track } from "./motion";
import { useThemeColors } from "@/hooks/useTheme";
import type { PrintKind } from "@/lib/firstPrint";

/** Where the picked tile sits: across from the middle, down from the top of the pager, in points. Size 0 means nothing is picked. */
export type TileOrigin = { x: number; y: number; dot: number };

/** Page positions, in `data/onboarding.ts` order. */
const PICK = 0, CHECK = 1, PAY = 2, RIDE = 3, DOOR = 4, RANK = 5, RESULT = 6;
const DOT = 236;
const PRINT = 150;
const LOOP_MS = 4200;
/** Life for a while, then rest: nothing keeps moving behind someone who is reading. */
const LOOPS = 4;
/** A tag that has left is gone, not parked just past the edge where a smaller scene would show it. */
const AWAY = [0, 1, 1, 0];

type Props = {
  position: SharedValue<number>;
  origin: SharedValue<TileOrigin>;
  width: number;
  height: number;
  /** The last page has more words, so its scene is a little shorter. */
  resultHeight: number;
  active: number;
  kind: PrintKind;
};

/**
 * One print, one lit dot, one road.
 *
 * The dot GRIDGO's mark lights is the stage. It starts under the print the
 * customer picks, opens into a field for the artwork check and the payment,
 * climbs to become the sun over the ride, and settles behind the front door.
 * Everything reads `position`, so a swipe scrubs the story in both directions.
 */
export function PrintJourney({ position, origin, width, height, resultHeight, active, kind }: Props) {
  const reduced = useReducedMotion();
  const theme = useThemeColors();
  const { fontScale } = useWindowDimensions();
  // The scene is drawn to fill a 250 by 256 field, edge to edge on a phone.
  const unit = Math.min(width / 250, height / 256, 2.2);
  const resultUnit = Math.min(width / 268, resultHeight / 270, 2.2);
  /** Half the screen in stage units, so off-screen is off-screen on every phone. */
  const side = width / unit / 2;
  const idle = useSharedValue(0);
  const alive = !reduced && (active === CHECK || active === PAY || active === RIDE || active === DOOR || active === RESULT);

  useEffect(() => {
    if (!alive) return;
    // A page turn can catch the loop part way. That round finishes first, because a
    // repeat starts every round from where it began and the wheels would snap back.
    if (idle.get() >= 1) idle.set(0);
    const linear = Easing.linear;
    idle.set(withSequence(
      withTiming(1, { duration: LOOP_MS * (1 - idle.get()), easing: linear }),
      withTiming(0, { duration: 0 }),
      withRepeat(withTiming(1, { duration: LOOP_MS, easing: linear }), LOOPS - 1, false),
    ));
    return () => {
      cancelAnimation(idle);
      // Ease back to rest from wherever the loop was, rather than jumping there.
      idle.set(withTiming(Math.round(idle.get()), { duration: 260 }, (done) => { if (done) idle.set(0); }));
    };
  }, [alive, active, idle]);

  const stage = useAnimatedStyle(() => {
    const t = position.get();
    const ending = t > RANK;
    return {
      opacity: interpolate(t, [DOOR, DOOR + 0.6, RESULT - 0.6, RESULT], [1, 0, 0, 1], "clamp"),
      transform: [{ translateY: ending ? (resultHeight - height) / 2 : 0 }, { scale: ending ? resultUnit / unit : 1 }],
    };
  });

  const dot = useAnimatedStyle(() => {
    const t = position.get();
    const from = origin.get();
    const at = [PICK, CHECK, PAY, RIDE, DOOR, RANK, RESULT];
    return {
      opacity: t <= 0 ? 0 : 1,
      transform: [
        { translateX: interpolate(t, at, [from.x, 0, 0, 78 * unit, -14 * unit, 0, 0], "clamp") },
        { translateY: interpolate(t, at, [from.y - height / 2, -6 * unit, -10 * unit, -78 * unit, -4 * unit, -60 * unit, -4 * unit], "clamp") },
        { scale: interpolate(t, at, [from.dot / (DOT * unit), 1, 1, 0.42, 1.02, 0.6, 0.96], "clamp") },
      ],
    };
  });

  // The print, its mailer and its slip travel as one parcel from the payment on.
  const parcel = useAnimatedStyle(() => {
    const t = position.get();
    const from = origin.get();
    const at = [PICK, CHECK, PAY, RIDE, DOOR, RANK, RESULT];
    const hop = t > PAY && t < DOOR ? Math.sin((t % 1) * Math.PI) * 58 : t < CHECK ? Math.sin(t * Math.PI) * 26 : 0;
    const bump = t > PAY + 0.9 && t < RIDE + 0.1 ? Math.abs(Math.sin(idle.get() * Math.PI * 10)) * 1.6 : 0;
    return {
      opacity: t <= 0 ? 0 : from.dot > 0 ? 1 : interpolate(t, [0, 0.5], [0, 1], "clamp"),
      transform: [
        { translateX: interpolate(t, at, [from.x, 0, 0, -72 * unit, -62 * unit, 0, 0], "clamp") },
        { translateY: interpolate(t, at, [from.dot > 0 ? from.y - height / 2 : -150 * unit, -10 * unit, 0, 6 * unit, 54 * unit, 0, -8 * unit], "clamp") - (hop + bump) * unit },
        { rotate: `${interpolate(t, [PICK, 0.5, CHECK, PAY, 2.5, RIDE, 3.5, DOOR, RANK, RESULT], [0, 12, -5, 0, -14, -3, 16, 0, 0, -5], "clamp")}deg` },
        { scale: interpolate(t, at, [from.dot > 0 ? (from.dot * 0.94) / (PRINT * unit) : 1, 1.08, 1, 0.5, 0.56, 0.7, 1.12], "clamp") },
      ],
    };
  });
  const inside = useTrack(position, unit, { at: [CHECK, PAY, RANK, RANK + 0.2], y: [0, -30, -30, 0], scale: [1, 0.8, 0.8, 1] });
  // In from the side, clear of the words below, and under the print as it drops.
  const mailer: Track = { at: [CHECK, CHECK + 0.1, PAY - 0.2, PAY, RANK, RANK + 0.1], x: [-side - 110, -side - 110, 8, 0, 0, 0], y: [52, 52, 40, 26, 26, 26], turn: [-24, -24, 4, 0, 0, 0], opacity: [0, 1, 1, 1, 1, 0] };
  const mailerBack = useTrack(position, unit, mailer);
  const mailerFront = useTrack(position, unit, mailer);
  const slip = useTrack(position, unit, { at: [PAY - 0.4, PAY, PAY + 0.5, RANK, RANK + 0.1], x: [150, 62, 48, 48, 48], y: [-60, 26, 34, 34, 34], turn: [40, 9, 9, 9, 9], scale: [1.2, 1, 0.8, 0.8, 0.8], opacity: [0, 1, 1, 1, 0] });

  const crop = useTrack(position, unit, { at: [0.4, CHECK, 1.5], scale: [1.5, 1, 1.35], opacity: [0, 1, 0], y: [-10, -10, -10] });
  const loupe = useAnimatedStyle(() => {
    const t = position.get();
    const angle = idle.get() * Math.PI * 2;
    return {
      opacity: interpolate(t, [0.35, 0.6, 1.4, 1.65], [0, 1, 1, 0], "clamp"),
      transform: [
        { translateX: (interpolate(t, [0.35, CHECK, 1.65], [side + 60, 52, side + 60], "clamp") - 26 * (1 - Math.cos(angle))) * unit },
        { translateY: (interpolate(t, [0.35, CHECK, 1.65], [60, 26, -60], "clamp") - 26 * Math.sin(angle)) * unit },
        { rotate: `${interpolate(t, [0.35, CHECK, 1.65], [30, 0, -20], "clamp")}deg` },
      ],
    };
  });
  const approved = useTrack(position, unit, { at: [0.72, 0.92, CHECK, 1.3, 1.6], x: [-78, -78, -78, -78, -100], y: [66, 66, 66, 66, 40], scale: [0, 1.22, 1, 1, 0], turn: [-50, 8, -8, -8, -40] });

  const ground = useAnimatedStyle(() => {
    const t = position.get();
    return {
      opacity: interpolate(t, [PAY + 0.05, PAY + 0.2, DOOR + 0.3, DOOR + 0.6], [0, 1, 1, 0], "clamp"),
      transform: [{ scaleX: interpolate(t, [PAY + 0.05, RIDE - 0.3], [0.02, 1], "clamp") }],
    };
  });
  const dashes = useAnimatedStyle(() => {
    const t = position.get();
    const travelled = (Math.max(0, t - PAY) * 230 + (t > RIDE - 0.5 && t < RIDE + 0.5 ? idle.get() * 440 : 0)) % 44;
    return {
      opacity: interpolate(t, [PAY + 0.3, RIDE - 0.2, RIDE + 0.5, DOOR - 0.1], [0, 1, 1, 0], "clamp"),
      transform: [{ translateX: -travelled * unit }],
    };
  });
  const hills = useTrack(position, unit, { at: [PAY + 0.2, RIDE - 0.2, RIDE, DOOR - 0.2, DOOR], x: [210, 90, 60, -90, -120], y: [48, 33, 33, 33, 33], opacity: [0, 1, 1, 0.9, 0] });
  const scooter = useAnimatedStyle(() => {
    const t = position.get();
    const bump = Math.abs(Math.sin(idle.get() * Math.PI * 10)) * 1.2;
    return {
      opacity: t > PAY && t < DOOR ? 1 : 0,
      transform: [
        { translateX: interpolate(t, [PAY + 0.1, RIDE, RIDE + 0.25, DOOR], [-side - 130, 0, 20, side + 130], "clamp") * unit },
        { translateY: (18 - bump) * unit },
        { rotate: `${interpolate(t, [PAY + 0.4, RIDE - 0.1, RIDE, RIDE + 0.25, RIDE + 0.6], [2, 3, 0, -7, -3], "clamp")}deg` },
      ],
    };
  });
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: `${position.get() * 900 + idle.get() * 1440}deg` }],
  }));
  const speed = useTrack(position, unit, { at: [PAY + 0.6, RIDE, RIDE + 0.4], x: [-side - 60, -side + 14, -side - 60], opacity: [0, 1, 0] }, { idle, y: 1.5 });

  const door = useTrack(position, unit, { at: [RIDE + 0.1, DOOR, DOOR + 0.5], x: [side + 90, 44, 20], y: [-1, -1, -1], opacity: [1, 1, 0] });
  const bell = useAnimatedStyle(() => {
    const t = position.get();
    // Two bursts a loop, dying away, like a hand on a bell pull.
    const beat = (idle.get() * 2) % 1;
    const swing = Math.sin(beat * Math.PI * 9) * Math.max(0, 1 - beat * 1.8) * 17;
    return {
      opacity: interpolate(t, [RIDE + 0.45, RIDE + 0.65, DOOR + 0.3, DOOR + 0.5], [0, 1, 1, 0], "clamp"),
      transform: [
        { translateX: -68 * unit },
        { translateY: interpolate(t, [RIDE + 0.4, DOOR - 0.12, DOOR], [-190, -46, -54], "clamp") * unit },
        { rotate: `${swing + interpolate(t, [RIDE + 0.5, RIDE + 0.75, DOOR], [-26, 18, -6], "clamp")}deg` },
      ],
    };
  });
  const rings = useAnimatedStyle(() => {
    const beat = (idle.get() * 2) % 1;
    const idling = idle.get() > 0 && idle.get() < 1;
    return {
      opacity: interpolate(position.get(), [DOOR - 0.15, DOOR, DOOR + 0.3], [0, 1, 0], "clamp") * (idling ? Math.max(0.35, 1 - beat) : 1),
      transform: [{ translateX: -68 * unit }, { translateY: -60 * unit }, { scale: idling ? 0.92 + beat * 0.16 : 1 }],
    };
  });

  const tagCheck = useTrack(position, unit, { at: [0.55, 0.88, CHECK, 1.45], x: [side + 70, 62, 66, side + 60], y: [-70, -98, -96, -120], turn: [34, 2, 6, 18], scale: [0.5, 1.12, 1, 0.7], opacity: AWAY }, { idle, y: 2.5 });
  const tagPay = useTrack(position, unit, { at: [1.55, 1.88, PAY, 2.45], x: [-side - 70, -58, -62, -side - 70], y: [-70, -107, -104, -130], turn: [-34, -3, -7, -18], scale: [0.5, 1.12, 1, 0.7], opacity: AWAY }, { idle, y: 2.5 });
  const tagRide = useTrack(position, unit, { at: [2.55, 2.88, RIDE, 3.45], x: [-side - 70, -62, -66, -side - 70], y: [-70, -88, -84, -110], turn: [-30, -1, -5, -14], scale: [0.5, 1.12, 1, 0.7], opacity: AWAY }, { idle, y: 2.5 });

  return (
    <View aria-hidden pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height }}>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, stage]}>
        <Piece unit={unit} width={640} height={150} style={hills}><Hills /></Piece>
        <Piece unit={unit} width={DOT} height={DOT} style={dot}>
          <View style={{ flex: 1, borderRadius: DOT * unit, backgroundColor: gold }} />
        </Piece>

        <Piece unit={unit} width={side * 2} height={4.5} style={[{ marginTop: 106 * unit }, ground]}>
          <View style={{ flex: 1, backgroundColor: theme.textPrimary }} />
        </Piece>
        <Piece unit={unit} width={side * 2 + 88} height={4} style={[{ marginTop: 120 * unit, marginLeft: -(side + 0) * unit, flexDirection: "row", gap: 20 * unit }, dashes]}>
          {Array.from({ length: Math.ceil((side * 2 + 88) / 44) }, (_, i) => (
            <View key={i} style={{ width: 24 * unit, height: 4 * unit, borderRadius: 2 * unit, backgroundColor: theme.outline }} />
          ))}
        </Piece>

        <Piece unit={unit} width={200} height={200} style={crop}><CropMarks /></Piece>
        <Piece unit={unit} width={150} height={210} style={door}><FrontDoor /></Piece>
        <Piece unit={unit} width={132} height={80} style={rings}><RingLines /></Piece>
        <Piece unit={unit} width={104} height={104} style={[{ transformOrigin: "50% 12%" }, bell]}><Bell /></Piece>

        <Piece unit={unit} width={54} height={40} style={speed}>
          <View style={{ gap: 11 * unit }}>
            {[26, 16, 30].map((length, i) => (
              <View key={length} style={{ marginLeft: i === 1 ? 14 * unit : 0, width: length * unit, height: 5 * unit, borderRadius: 3 * unit, backgroundColor: theme.textPrimary }} />
            ))}
          </View>
        </Piece>
        <Piece unit={unit} width={230} height={180} style={scooter}>
          <Scooter />
          {[43, 164].map((left) => (
            <Animated.View key={left} testID="journey-wheel" style={[{ position: "absolute", left: left * unit, top: 132 * unit, width: 46 * unit, height: 46 * unit }, spin]}>
              <Wheel />
            </Animated.View>
          ))}
        </Piece>

        {/* Last, so the print is never behind anything it is not inside of. */}
        <Piece unit={unit} width={PRINT} height={PRINT} style={parcel}>
          <Piece unit={unit} width={176} height={143} style={mailerBack}><MailerBack /></Piece>
          <Piece unit={unit} width={PRINT} height={PRINT} style={inside}><PrintArt kind={kind} /></Piece>
          <Piece unit={unit} width={176} height={143} style={mailerFront}><MailerFront /></Piece>
          <Piece unit={unit} width={62} height={74} style={slip}><QrSlip /></Piece>
        </Piece>

        <Piece unit={unit} width={132} height={132} style={loupe}><Loupe /></Piece>
        <Piece unit={unit} width={60} height={60} style={approved}><CheckBadge /></Piece>
        {/* A small phone leaves the scene no room for them, sooner with larger text. */}
        {tagFits(unit, fontScale) ? (
          <>
            <Piece unit={unit} width={170} height={36} style={tagCheck}><Tag>Your OK first</Tag></Piece>
            <Piece unit={unit} width={170} height={36} style={tagPay}><Tag>Receipt sent</Tag></Piece>
            <Piece unit={unit} width={170} height={36} style={tagRide}><Tag>On the way</Tag></Piece>
          </>
        ) : null}

        {BURST.map((piece, i) => <Burst key={i} index={i} unit={unit} position={position} {...piece} />)}
      </Animated.View>
    </View>
  );
}

// Nine pieces, for the nine dots. One is the spark.
const BURST = [
  { x: -116, y: -78, size: 15, color: coral }, { x: -88, y: -106, size: 10, color: mint }, { x: -36, y: -128, size: 13, color: gold },
  { x: 40, y: -130, size: 10, color: coral }, { x: 92, y: -100, size: 0, color: gold }, { x: 122, y: -56, size: 13, color: mint },
  { x: 121, y: 62, size: 10, color: gold }, { x: -122, y: 46, size: 11, color: mint }, { x: -100, y: 100, size: 0, color: paper },
] as const;

function Burst({ index, unit, position, x, y, size, color }: (typeof BURST)[number] & { index: number; unit: number; position: SharedValue<number> }) {
  const theme = useThemeColors();
  const start = RESULT - 0.42 + (index % 3) * 0.05;
  const style = useTrack(position, unit, { at: [start, RESULT - 0.05, RESULT], x: [0, x * 1.08, x], y: [0, y * 1.08, y], scale: [0, 1.15, 1], turn: [-120, 0, 0] });
  return (
    <Piece unit={unit} width={size || 28} height={size || 30} style={style}>
      {size ? <View style={{ flex: 1, borderRadius: 99, borderWidth: 2.5, borderColor: theme.textPrimary, backgroundColor: color }} /> : <Spark color={color} />}
    </Piece>
  );
}
