import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarDays, Check, ChevronRight, Zap, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { Screen } from "@/components/Screen";
import { fontFamily } from "@/constants/fonts";
import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { HOW_SOON_CHOICES, HOW_SOON_TITLE, readHowSoonParams, regularTarget, type HowSoonAnswer } from "@/lib/howSoon";
import { CarryOver } from "@/components/oneOrder/CarryOver";
import { oneOrderOn } from "@/lib/oneOrder";
import { expressPlanHref } from "@/lib/planExpress";
import { useHowSoon } from "@/store/howSoon";
import { usePlatformSettings } from "@/store/platformSettings";

const ICONS: Record<HowSoonAnswer, LucideIcon> = { soon: Zap, regular: CalendarDays };

/**
 * "How soon do you need it?" (`lib/howSoon.ts`): the one question before a
 * document or plan order picks its files. Drawn from what the app already
 * holds — no read, no spinner. The question sits with its two choices low on
 * the screen, in the thumb's reach, under one small picture of the choice;
 * each answer continues at once: "As soon as possible" opens Express exactly
 * as before, "Plan it for later" starts the regular flow for the same product.
 * Back from either comes here with the answer still marked, and the marked
 * "Plan it for later" continues the order it started.
 */
export default function HowSoonScreen() {
  const { plan, target } = readHowSoonParams(useLocalSearchParams());
  // The one order flow asks this on Preview. Settings can arrive after the tap.
  const one = usePlatformSettings((s) => oneOrderOn(s.settings));
  const prepared = useHowSoon((s) => s.prepared);
  if (one) return <CarryOver carried={!!prepared} plan={!!plan} category={target?.category ?? ""}
    subcategory={target ? target.subcategory : plan ? undefined : "document_printing"} />;
  return <HowSoonQuestion plan={plan} target={target} />;
}

function HowSoonQuestion({ plan, target }: ReturnType<typeof readHowSoonParams>) {
  const router = useRouter();
  const answer = useHowSoon((state) => state.answer);
  const reducedMotion = useReducedMotion();

  const choose = (next: HowSoonAnswer) => {
    useHowSoon.getState().choose(next);
    if (next === "soon") {
      // `from` tells Express the question is its parent, so "Order the regular way" removes both.
      router.push(plan ? expressPlanHref(plan, target, "how-soon") : { pathname: "/express", params: { from: "how-soon" } });
      return;
    }
    // A job already started here (or by a Reorder): continue it, same product, same carry.
    const prepared = useHowSoon.getState().prepared;
    if (prepared) {
      router.push(whenHref(prepared));
      return;
    }
    const regular = target ?? regularTarget(plan, api.productCategoriesNow());
    beginPrintJob(regular);
    useHowSoon.getState().prepare(regular);
    router.push(whenHref(regular));
  };

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen flex-1" contentContainerClassName="gg-page grow pb-4 pt-4">
        <View className="min-h-32 flex-1 py-4" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ChoiceMark reducedMotion={reducedMotion} />
        </View>

        <View className="gap-4">
          <Text className="text-h2 text-text-primary" accessibilityRole="header">
            {HOW_SOON_TITLE}
          </Text>
          <View className="gap-3" accessibilityRole="radiogroup" accessibilityLabel={HOW_SOON_TITLE}>
            {HOW_SOON_CHOICES.map((choice, index) => (
              <Animated.View
                key={choice.answer}
                entering={reducedMotion ? undefined : FadeInDown.duration(220).delay(index * 60)}
              >
                <ChoiceCard
                  answer={choice.answer}
                  label={choice.label}
                  line={choice.line}
                  chosen={answer === choice.answer}
                  onPress={() => choose(choice.answer)}
                />
              </Animated.View>
            ))}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

/**
 * The picture over the question: the two answers as two printed sheets. A
 * yellow one, bolt and "Now", lies over a calendar one marked "Later" with one
 * day picked. The same bolt, calendar and yellow sit on the choices below, so
 * the picture says what the question is about before a word is read.
 *
 * Views and tokens only (no image to load). It is drawn at one size and scaled
 * as a whole to the room above the question, so it fills a tall phone and
 * shrinks on a short one or at large text without ever moving the choices;
 * its words are part of the drawing and do not follow the phone's text size.
 * Pops in once; still under reduced motion.
 */
function ChoiceMark({ reducedMotion }: { reducedMotion: boolean }) {
  const colors = useThemeColors();
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const scale = room
    ? Math.max(0.35, Math.min(1.15, room.width / SCENE_WIDTH, room.height / SCENE_HEIGHT))
    : 1;

  return (
    <View
      className="flex-1 self-stretch items-center justify-center"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setRoom((held) => (held && held.width === width && held.height === height ? held : { width, height }));
      }}
    >
      {room ? (
        <Animated.View
          testID="how-soon-picture"
          entering={reducedMotion ? undefined : ZoomIn.duration(240)}
          style={{ position: "absolute", width: SCENE_WIDTH, height: SCENE_HEIGHT }}
        >
          <View className="flex-1" style={{ transform: [{ scale }] }}>
            {/* Later: the calendar sheet, underneath. */}
            <View
              className="absolute rounded-card border border-outline bg-surface p-3.5"
              style={{ left: 164, top: 6, width: 166, height: 216, transform: [{ rotate: "4deg" }] }}
            >
              <View className="flex-row items-center justify-between">
                <Text
                  allowFontScaling={false}
                  className="text-text-primary"
                  style={{ fontFamily: fontFamily.black, fontSize: 24, lineHeight: 28 }}
                >
                  Later
                </Text>
                <CalendarDays size={24} color={colors.textPrimary} strokeWidth={2} />
              </View>
              <View className="mt-3 flex-row justify-between">
                {WEEKDAYS.map((day, index) => (
                  <Text
                    key={index}
                    allowFontScaling={false}
                    className="text-center font-medium text-text-muted"
                    style={{ width: DAY_DOT + 4, fontSize: 12, lineHeight: 14 }}
                  >
                    {day}
                  </Text>
                ))}
              </View>
              <View className="mt-3.5 flex-1 justify-between pb-1.5">
                {CALENDAR_WEEKS.map((week, row) => (
                  <View key={row} className="flex-row justify-between">
                    {week.map((day, column) => (
                      <View
                        key={column}
                        className="items-center justify-center"
                        style={{ width: DAY_DOT + 4, height: DAY_DOT }}
                      >
                        {day === "picked" ? (
                          <View
                            className="absolute rounded-pill bg-action-yellow"
                            style={{ width: 26, height: 26, borderWidth: 2, borderColor: colors.textPrimary }}
                          />
                        ) : (
                          <View
                            className="rounded-pill bg-outline"
                            style={{ width: DAY_DOT, height: DAY_DOT, opacity: day === "before" ? 0.45 : 1 }}
                          />
                        )}
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </View>

            {/* Now: the yellow sheet, on top. */}
            <View
              className="absolute justify-between rounded-card bg-action-yellow px-6 pb-7 pt-6"
              style={{ left: 10, top: 24, width: 150, height: 204, transform: [{ rotate: "-6deg" }] }}
            >
              <Zap size={72} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={1.5} />
              <View>
                <Text
                  allowFontScaling={false}
                  className="text-action-yellow-on"
                  style={{ fontFamily: fontFamily.black, fontSize: 38, lineHeight: 42 }}
                >
                  Now
                </Text>
                <View className="mt-1.5 gap-1.5">
                  <View className="h-1 rounded-pill bg-action-yellow-on" style={{ width: 102 }} />
                  <View className="h-1 rounded-pill bg-action-yellow-on" style={{ width: 70 }} />
                </View>
              </View>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const SCENE_WIDTH = 340;
const SCENE_HEIGHT = 236;
const DAY_DOT = 11;
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"] as const;

/** Four weeks on the calendar sheet: last month's tail, then one day picked. */
const CALENDAR_WEEKS: readonly (readonly ("before" | "day" | "picked")[])[] = [
  ["before", "before", "before", "day", "day", "day", "day"],
  ["day", "day", "day", "day", "day", "day", "day"],
  ["day", "day", "day", "day", "picked", "day", "day"],
  ["day", "day", "day", "day", "day", "day", "day"],
];

function ChoiceCard({
  answer,
  label,
  line,
  chosen,
  onPress,
}: {
  answer: HowSoonAnswer;
  label: string;
  line: string;
  chosen: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const Icon = ICONS[answer];
  const soon = answer === "soon";
  return (
    <Pressable
      testID={`how-soon-${answer}`}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      aria-checked={chosen}
      accessibilityLabel={`${label}. ${line}`}
      className="min-h-24 flex-row items-center gap-3 rounded-card bg-surface px-4 py-4"
      style={({ pressed }) => ({
        borderWidth: chosen ? 2 : 1,
        borderColor: chosen ? colors.textPrimary : colors.outline,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {/* The one yellow here is the quick choice's mark: the screen's primary answer. */}
      <View
        className={`h-12 w-12 items-center justify-center rounded-pill ${soon ? "bg-action-yellow" : "bg-surface-variant"}`}
      >
        <Icon
          size={22}
          color={soon ? colors.actionYellowOn : colors.textPrimary}
          fill={soon ? colors.actionYellowOn : "none"}
          strokeWidth={2}
        />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-body-lg font-bold text-text-primary">{label}</Text>
        <Text className="mt-0.5 text-body text-text-secondary">{line}</Text>
      </View>
      {chosen ? (
        <Check size={22} color={colors.textPrimary} strokeWidth={2.5} />
      ) : (
        <ChevronRight size={22} color={colors.textMuted} strokeWidth={2} />
      )}
    </Pressable>
  );
}
