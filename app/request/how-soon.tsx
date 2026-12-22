import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowRight, Check } from "lucide-react-native";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { CarryOver } from "@/components/oneOrder/CarryOver";
import { Pressable } from "@/components/Pressable";
import { PrintTimingArt, PrintTimingIcon } from "@/components/PrintTimingArt";
import { Screen } from "@/components/Screen";
import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { HOW_SOON_CHOICES, HOW_SOON_TITLE, readHowSoonParams, regularTarget, type HowSoonAnswer } from "@/lib/howSoon";
import { oneOrderOn } from "@/lib/oneOrder";
import { expressPlanHref } from "@/lib/planExpress";
import { useExpress } from "@/store/express";
import { useHowSoon } from "@/store/howSoon";
import { usePlatformSettings } from "@/store/platformSettings";
import { useReorderJob } from "@/store/reorderJob";

/**
 * Ask before picking files. Either choice continues immediately. Back shows
 * the last choice, and returning to the date step keeps its prepared order.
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
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height / fontScale < 650;
  // Give the text the icons’ space before the card titles start to wrap.
  const showIcons = width / fontScale >= 350;

  const choose = (next: HowSoonAnswer) => {
    useHowSoon.getState().choose(next);
    if (next === "soon") {
      // A Reorder prepared this job: its files come along, as they do to the regular order.
      const again = useHowSoon.getState().prepared && useReorderJob.getState().job?.prints;
      if (again?.length) void useExpress.getState().startReorder(again);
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
      <ScrollView
        overScrollMode="never"
        className="gg-screen flex-1"
        contentContainerClassName="gg-page grow items-center justify-center py-6"
      >
        <View
          testID="how-soon-picture"
          className={compact ? "h-32 w-full" : "h-48 w-full"}
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <PrintTimingArt />
        </View>
        <Text
          className="mt-5 text-center text-display text-text-primary"
          style={{ maxWidth: Math.min(width - 32, 224 * fontScale) }}
          textBreakStrategy="balanced"
          accessibilityRole="header"
        >
          {HOW_SOON_TITLE}
        </Text>
        <View className="mt-8 w-full max-w-md gap-4" accessibilityRole="radiogroup" accessibilityLabel={HOW_SOON_TITLE}>
          {HOW_SOON_CHOICES.map((choice, index) => (
            <Animated.View
              key={choice.answer}
              entering={reducedMotion ? undefined : FadeInDown.duration(220).delay(index * 60)}
            >
              <ChoiceCard
                {...choice}
                showIcon={showIcons}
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
  showIcon,
  chosen,
  onPress,
}: {
  answer: HowSoonAnswer;
  label: string;
  line: string;
  showIcon: boolean;
  chosen: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const soon = answer === "soon";
  const foreground = soon ? colors.actionYellowOn : colors.textPrimary;
  return (
    <Pressable
      testID={`how-soon-${answer}`}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      aria-checked={chosen}
      accessibilityLabel={`${label}. ${line}`}
      className={`min-h-28 flex-row items-center gap-3 rounded-card px-4 py-4 ${soon ? "bg-action-yellow" : "bg-surface"}`}
      style={({ pressed }) => ({
        borderWidth: chosen ? 2 : 1,
        borderColor: chosen ? colors.textPrimary : soon ? colors.actionYellow : colors.outline,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {showIcon && <PrintTimingIcon answer={answer} />}
      <View className="min-w-0 flex-1 gap-1">
        <Text className={`text-h3 ${soon ? "text-action-yellow-on" : "text-text-primary"}`}>{label}</Text>
        <Text className={`text-body ${soon ? "text-action-yellow-on" : "text-text-secondary"}`}>{line}</Text>
      </View>
      {chosen ? (
        <Check size={22} color={foreground} strokeWidth={2.5} />
      ) : (
        <ArrowRight size={22} color={foreground} strokeWidth={2} />
      )}
    </Pressable>
  );
}
