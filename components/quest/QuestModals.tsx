import { useContext, useEffect, useState, type ReactNode } from "react";
import { Image, Modal, Platform, ScrollView, Text, View, useWindowDimensions, type ImageStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderHeightContext } from "expo-router/react-navigation";

import { Pressable } from "@/components/Pressable";
import { PixelPanel, PixelStar, PixelText, QuestLabel, useQuestPalette } from "@/components/quest/QuestKit";
import { fontFamily } from "@/constants/fonts";
import { images, type QuestStageKey } from "@/constants/images";
import { questColors } from "@/constants/theme";
import { useFontScale } from "@/hooks/useFontScale";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { STREET_HEIGHT, STREET_WIDTH, XENO_BOX, levelSpec, streetMetrics, type QuestMoment } from "@/lib/foundingQuest";
import { FOUNDING_TESTER_REWARD_DAYS, type StepRow } from "@/lib/foundingTester";

type PixelImageStyle = ImageStyle & { imageRendering?: "pixelated" };
const PIXEL_IMAGE_STYLE: PixelImageStyle = Platform.OS === "web" ? { imageRendering: "pixelated" } : {};

/** The report's pop-up: 350 wide, 4 px yellow line, 8 px drop; narrower phones keep 20 px each side. */
const MODAL_WIDTH = 350;

/**
 * The once-only pop-ups (Level clear, Bug squashed, Friend joined), each a
 * report screen (F, H, I). Quest complete is the screen itself (G), not a
 * pop-up. Transform and opacity animation only.
 */
export function QuestMomentModal({
  moment,
  steps,
  bugAmount,
  onContinue,
}: {
  moment: QuestMoment | null;
  steps: readonly StepRow[];
  bugAmount: string | null;
  onContinue: () => void;
}) {
  if (!moment || moment.kind === "quest_complete") return null;
  return (
    <QuestDialog testID={`quest-modal-${moment.kind}`} placement={moment.kind === "level_clear" ? "top" : "belowStreet"} onClose={onContinue}>
      {moment.kind === "level_clear" ? (
        <LevelClearBody
          level={moment.level}
          fromStage={moment.fromStage}
          toStage={moment.toStage}
          nextStep={steps[moment.level] ?? null}
          onContinue={onContinue}
        />
      ) : moment.kind === "bug_squashed" ? (
        <BonusBody
          heading="BUG SQUASHED!"
          sprite={images.quest.trophy}
          spriteWidth={60}
          spriteHeight={90}
          title="Gold bug trophy"
          body={`Xeno turned your bug report into a trophy for your street.${bugAmount ? `\n${bugAmount} is yours once GRIDGO checks the report.` : ""}`}
          button="NICE"
          onContinue={onContinue}
        />
      ) : (
        <BonusBody
          heading="FRIEND JOINED!"
          sprite={images.quest.friend}
          spriteWidth={126}
          spriteHeight={66}
          title="A new neighbor"
          body="Your friend downloaded GRIDGO with your link and set up a drafting table on your street. You both get a voucher after their first paid order."
          button="YAY"
          onContinue={onContinue}
        />
      )}
    </QuestDialog>
  );
}

/**
 * Where the report draws each pop-up: Level clear high, 80 px under the top of
 * the header, and the bonuses with their top just under the street, so the new
 * trophy or friend in the park stays in view. A phone too short for that gets
 * Level clear centred and a bonus pinned to the bottom.
 */
type Placement = "top" | "belowStreet" | "center";

/** The report's gap between the street's bottom edge and a bonus pop-up. */
const BELOW_STREET_GAP = 36;
/** Tallest bonus pop-up (Bug squashed, about 382 pt) with a little room. */
const BONUS_DIALOG_ROOM = 400;

function QuestDialog({
  testID,
  placement = "center",
  onClose,
  children,
}: {
  testID: string;
  placement?: Placement;
  onClose: () => void;
  children: ReactNode;
}) {
  const palette = useQuestPalette();
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const headerHeight = useContext(HeaderHeightContext) ?? insets.top + 64;
  const roomy = height - insets.top - insets.bottom >= 720;
  const belowStreetTop = headerHeight + streetMetrics(Math.min(width, 480)).height + BELOW_STREET_GAP;
  const fitsBelowStreet = height - belowStreetTop - insets.bottom - 16 >= BONUS_DIALOG_ROOM;
  const place =
    placement === "belowStreet" ? (fitsBelowStreet ? "belowStreet" : "bottom") : roomy ? placement : "center";
  const pop = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      pop.value = 1;
      return;
    }
    pop.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [pop, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: pop.value, transform: [{ scale: 0.92 + pop.value * 0.08 }] }));

  const panel = (
    <Animated.View testID={testID} style={[{ width: Math.min(MODAL_WIDTH, width - 40) }, style]}>
      <PixelPanel fill={palette.panel} line={questColors.yellow} lineWidth={4} drop={questColors.yellowDrop} dropHeight={8} radius={12}>
        {children}
      </PixelPanel>
    </Animated.View>
  );

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      {placement === "top" ? (
        <ScrollView
          testID="quest-level-scroll"
          style={{ flex: 1, backgroundColor: palette.scrim }}
          contentContainerStyle={{
            flexGrow: 1,
            alignItems: "center",
            justifyContent: roomy ? "flex-start" : "center",
            paddingTop: roomy ? insets.top + 80 : 24,
            paddingBottom: insets.bottom + 24,
          }}
          bounces={false}
        >
          {panel}
        </ScrollView>
      ) : (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: place === "belowStreet" ? "flex-start" : place === "bottom" ? "flex-end" : "center",
            backgroundColor: palette.scrim,
            paddingTop: place === "belowStreet" ? belowStreetTop : 24,
            paddingBottom: place === "bottom" ? insets.bottom + 24 : 24,
          }}
        >
          {panel}
        </View>
      )}
    </Modal>
  );
}

/** F · Level clear: CLEAR!, the old street flashes into the new one, the NEW: tag, then the new star. */
function LevelClearBody({
  level,
  fromStage,
  toStage,
  nextStep,
  onContinue,
}: {
  level: number;
  fromStage: QuestStageKey;
  toStage: QuestStageKey;
  nextStep: StepRow | null;
  onContinue: () => void;
}) {
  const palette = useQuestPalette();
  const reduceMotion = useReducedMotion();
  const spec = levelSpec(level);
  const stacked = useFontScale() > 1.5;
  const [shown, setShown] = useState<QuestStageKey>(reduceMotion ? toStage : fromStage);
  const flash = useSharedValue(0);
  const tag = useSharedValue(reduceMotion ? 1 : 0);
  const star = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    flash.value = withDelay(450, withSequence(withTiming(1, { duration: 90 }), withDelay(120, withTiming(0, { duration: 240 }))));
    const swap = setTimeout(() => setShown(toStage), 560);
    tag.value = withDelay(900, withTiming(1, { duration: 160 }));
    star.value = withDelay(1150, withSequence(withTiming(1.35, { duration: 140, easing: Easing.out(Easing.cubic) }), withTiming(1, { duration: 120 })));
    return () => clearTimeout(swap);
  }, [flash, reduceMotion, star, tag, toStage]);

  const tagStyle = useAnimatedStyle(() => ({ opacity: tag.value, transform: [{ scale: 0.8 + tag.value * 0.2 }] }));
  const newStarStyle = useAnimatedStyle(() => ({ opacity: star.value > 0 ? 1 : 0, transform: [{ scale: star.value }] }));

  return (
    <View style={{ alignItems: "center", paddingTop: 15, paddingBottom: 16 }}>
      <QuestLabel color={palette.label}>LEVEL {level}</QuestLabel>
      <PixelText
        size={20}
        numberOfLines={1}
        adjustsFontSizeToFit
        color={palette.yellowInk}
        style={{ maxWidth: "92%", marginTop: 14, textShadowColor: questColors.yellowDrop, textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 0 }}
      >
        CLEAR!
      </PixelText>

      <View style={{ marginTop: 12, alignSelf: "stretch", paddingHorizontal: 5 }}>
        <StreetSnapshot stage={shown} crowned={toStage >= 5} flash={flash} />
      </View>

      {/* Size the badge to its label. A growing panel in this animated wrapper
          can take the full window height during native modal measurement. */}
      <Animated.View
        testID="quest-upgrade-badge"
        style={[{
          marginTop: 12,
          maxWidth: "92%",
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderWidth: 3,
          borderRadius: 4,
          borderColor: questColors.ink,
          backgroundColor: questColors.yellow,
        }, tagStyle]}
      >
        <QuestLabel bold color={questColors.yellowOn} style={{ textAlign: "center" }}>
          NEW: {spec.upgrade.toUpperCase()}
        </QuestLabel>
      </Animated.View>

      <View style={{ marginTop: 12, flexDirection: "row", gap: 14 }} accessible accessibilityLabel={`${level} of 5 stars`}>
        {Array.from({ length: 5 }, (_, index) =>
          index === level - 1 ? (
            <Animated.View key={index} style={newStarStyle}>
              <PixelStar cell={4.4} color={questColors.yellow} />
            </Animated.View>
          ) : (
            <PixelStar key={index} cell={4.4} color={index < level ? questColors.yellow : palette.starOff} />
          ),
        )}
      </View>

      <View style={{ marginTop: 14, alignSelf: "stretch", paddingHorizontal: 14, gap: 12 }}>
        {nextStep ? (
          <PixelPanel fill={palette.panelHigh} line={palette.line} radius={6}>
            <View
              style={{
                minHeight: 60,
                flexDirection: stacked ? "column" : "row",
                alignItems: "center",
                gap: stacked ? 6 : 16,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <PixelPanel fill={questColors.white} line={questColors.ink} radius={2} style={{ width: 42, height: 36 }}>
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                  <PixelText size={8} color={questColors.ink}>
                    {level + 1}
                  </PixelText>
                </View>
              </PixelPanel>
              <View style={stacked ? { alignItems: "center" } : { flex: 1, minWidth: 0 }}>
                <QuestLabel color={palette.yellowInk}>NEXT LEVEL</QuestLabel>
                <Text style={{ marginTop: 2, fontFamily: fontFamily.bold, fontSize: 18, lineHeight: 24, color: palette.title, textAlign: stacked ? "center" : "left" }}>
                  {nextStep.title}
                </Text>
              </View>
            </View>
          </PixelPanel>
        ) : null}
        <QuestButton testID="quest-modal-continue" label="CONTINUE" onPress={onContinue} />
      </View>
    </View>
  );
}

/**
 * The street as it now stands, framed the way F frames it: the full width of
 * the stage art cut to the rows between the clouds and the kerb (69 to 308).
 */
const SNAPSHOT_TOP = 69;
const SNAPSHOT_ROWS = 239;

function StreetSnapshot({
  stage,
  crowned,
  flash,
}: {
  stage: QuestStageKey;
  crowned: boolean;
  flash: SharedValue<number>;
}) {
  const [width, setWidth] = useState(0);
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const scale = width / STREET_WIDTH;
  return (
    <PixelPanel fill={questColors.white} line={questColors.ink} radius={2}>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{ height: Math.round(SNAPSHOT_ROWS * (scale || 326 / STREET_WIDTH)), overflow: "hidden" }}
      >
        {width > 0 ? (
          <>
            <Image
              testID={`quest-modal-stage-${stage}`}
              source={images.quest.stages[stage]}
              resizeMode="stretch"
              fadeDuration={0}
              style={[{ position: "absolute", left: 0, top: -SNAPSHOT_TOP * scale, width, height: STREET_HEIGHT * scale }, PIXEL_IMAGE_STYLE]}
            />
            <View
              style={{
                position: "absolute",
                left: XENO_BOX.left * scale,
                top: (XENO_BOX.top - SNAPSHOT_TOP) * scale,
                width: XENO_BOX.width * scale,
                height: XENO_BOX.height * scale,
                overflow: "hidden",
              }}
            >
              <Image
                source={crowned ? images.quest.xenoCrown : images.quest.xeno}
                resizeMode="stretch"
                fadeDuration={0}
                style={[{ width: XENO_BOX.stripWidth * scale, height: XENO_BOX.height * scale }, PIXEL_IMAGE_STYLE]}
              />
            </View>
          </>
        ) : null}
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: questColors.white }, flashStyle]} />
      </View>
    </PixelPanel>
  );
}

/** H · Bug squashed and I · Friend joined. */
function BonusBody({
  heading,
  sprite,
  spriteWidth,
  spriteHeight,
  title,
  body,
  button,
  onContinue,
}: {
  heading: string;
  sprite: number;
  spriteWidth: number;
  spriteHeight: number;
  title: string;
  body: string;
  button: string;
  onContinue: () => void;
}) {
  const palette = useQuestPalette();
  return (
    <View style={{ alignItems: "center", paddingTop: 16, paddingBottom: 16, paddingHorizontal: 14 }}>
      <QuestLabel color={palette.label}>BONUS</QuestLabel>
      <PixelText size={12} color={palette.yellowInk} style={{ marginTop: 14 }}>
        {heading}
      </PixelText>
      <Image
        source={sprite}
        resizeMode="stretch"
        fadeDuration={0}
        style={[{ marginTop: 16, width: spriteWidth, height: spriteHeight }, PIXEL_IMAGE_STYLE]}
      />
      <Text style={{ marginTop: 12, fontFamily: fontFamily.bold, fontSize: 20, lineHeight: 26, color: palette.title, textAlign: "center" }}>
        {title}
      </Text>
      <Text style={{ marginTop: 8, fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 22, color: palette.body, textAlign: "center" }}>
        {body}
      </Text>
      <View style={{ marginTop: 16, alignSelf: "stretch" }}>
        <QuestButton testID="quest-modal-continue" label={button} onPress={onContinue} />
      </View>
    </View>
  );
}

function QuestButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ height: 58, opacity: pressed ? 0.85 : 1 })}
    >
      <PixelPanel fill={questColors.yellow} line={questColors.ink} bevel={questColors.yellowBevel} bevelHeight={5} radius={6} style={{ flex: 1 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 4 }}>
          <PixelText size={9} color={questColors.yellowOn} numberOfLines={1} adjustsFontSizeToFit>
            {label}
          </PixelText>
        </View>
      </PixelPanel>
    </Pressable>
  );
}

/** The ? help: how the game works, in the pop-ups' own panel. */
export function QuestHelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const palette = useQuestPalette();
  if (!open) return null;
  const line = { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 22, color: palette.body } as const;

  return (
    <QuestDialog testID="quest-help-modal" onClose={onClose}>
      <View style={{ paddingTop: 16, paddingBottom: 16, paddingHorizontal: 14, maxHeight: 560 }}>
        <PixelText size={10} color={palette.yellowInk} style={{ textAlign: "center" }}>
          HOW IT WORKS
        </PixelText>
        <ScrollView style={{ marginTop: 14 }} showsVerticalScrollIndicator={false}>
          <View style={{ gap: 10 }}>
            <Text style={[line, { color: palette.title }]}>
              Each Founding User step you finish on a real GRIDGO order builds Xeno&apos;s shop one level, from the empty lot to the road to Stage 2.
            </Text>
            <Text style={line}>A step counts once GRIDGO confirms it. Tap a tile to see what it builds.</Text>
            <Text style={line}>
              Finish all five for your Founding User label and a voucher valid {FOUNDING_TESTER_REWARD_DAYS} days.
            </Text>
            <Text style={line}>
              The park gets a gold trophy when GRIDGO accepts a bug report of yours, and a friend at a drafting table when a friend signs up with your link.
            </Text>
            <Text style={[line, { fontSize: 14, color: palette.label }]}>Tap Xeno, the durian cart or Mt. Apo for fun. Nothing is saved.</Text>
          </View>
        </ScrollView>
        <View style={{ marginTop: 16 }}>
          <QuestButton testID="quest-help-close" label="GOT IT" onPress={onClose} />
        </View>
      </View>
    </QuestDialog>
  );
}
