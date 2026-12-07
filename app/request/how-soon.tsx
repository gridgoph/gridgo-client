import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarDays, Check, ChevronRight, Zap, type LucideIcon } from "lucide-react-native";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { Screen } from "@/components/Screen";
import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { EXPRESS_FILES_HREF } from "@/lib/expressGuide";
import {
  HOW_SOON_CHOICES,
  HOW_SOON_TITLE,
  howSoonLine,
  readHowSoonParams,
  regularTarget,
  type HowSoonAnswer,
} from "@/lib/howSoon";
import { expressPlanHref } from "@/lib/planExpress";
import { useHowSoon } from "@/store/howSoon";

const ICONS: Record<HowSoonAnswer, LucideIcon> = { soon: Zap, regular: CalendarDays };

/**
 * "How soon do you need it?" (`lib/howSoon.ts`): the one question before a
 * document or plan order picks its files. Drawn from what the app already
 * holds — no read, no spinner. The choices sit low on the screen, in the
 * thumb's reach, and each answer continues at once:
 * "As soon as possible" opens Express exactly as before, "Plan it for later"
 * starts the regular flow for the same product. Back from either comes here
 * with the answer still marked.
 */
export default function HowSoonScreen() {
  const router = useRouter();
  const { plan, target } = readHowSoonParams(useLocalSearchParams());
  const answer = useHowSoon((state) => state.answer);
  const reducedMotion = useReducedMotion();

  const choose = (next: HowSoonAnswer) => {
    useHowSoon.getState().choose(next);
    if (next === "soon") {
      router.push(plan ? expressPlanHref(plan) : EXPRESS_FILES_HREF);
      return;
    }
    // A Reorder has already set its job up with its past answers: continue it.
    const prepared = useHowSoon.getState().prepared;
    if (prepared) {
      router.push(whenHref(prepared));
      return;
    }
    const regular = target ?? regularTarget(plan, api.productCategoriesNow());
    beginPrintJob(regular);
    router.push(whenHref(regular));
  };

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen flex-1" contentContainerClassName="gg-page grow justify-between gap-8 pb-4 pt-4">
        <View>
          <Text className="text-h2 text-text-primary" accessibilityRole="header">
            {HOW_SOON_TITLE}
          </Text>
          <Text className="mt-1 text-body-lg text-text-secondary">{howSoonLine(plan)}</Text>
        </View>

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
      </ScrollView>
    </Screen>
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
