import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarDays, Check, ChevronRight, FileText, Zap, type LucideIcon } from "lucide-react-native";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { Screen } from "@/components/Screen";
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
        <View className="min-h-32 flex-1 items-center justify-center py-6" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
 * The picture over the question: a page between the two ways to get it, the
 * bolt and the calendar, built from the app's own icons and tokens. Pops in
 * once; still under reduced motion.
 */
function ChoiceMark({ reducedMotion }: { reducedMotion: boolean }) {
  const colors = useThemeColors();
  return (
    <Animated.View entering={reducedMotion ? undefined : ZoomIn.duration(240)} className="h-28 w-28 items-center justify-center">
      <View className="h-24 w-24 items-center justify-center rounded-pill bg-surface-variant">
        <FileText size={40} color={colors.textPrimary} strokeWidth={1.75} />
      </View>
      <View className="absolute right-0 top-1 h-10 w-10 items-center justify-center rounded-pill bg-action-yellow">
        <Zap size={18} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} />
      </View>
      <View className="absolute bottom-1 left-0 h-10 w-10 items-center justify-center rounded-pill border border-outline bg-surface">
        <CalendarDays size={18} color={colors.textPrimary} strokeWidth={2} />
      </View>
    </Animated.View>
  );
}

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
