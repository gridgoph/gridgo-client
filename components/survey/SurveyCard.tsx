import { useRouter, type Href } from "expo-router";
import { ChevronRight, CircleCheck } from "lucide-react-native";
import { Text, View, useWindowDimensions } from "react-native";
import { PrintSticker } from "@/components/PrintSticker";
import { useFontScale } from "@/hooks/useFontScale";
import { Pressable } from "@/components/Pressable";

import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useThemeColors } from "@/hooks/useTheme";
import { useVoucherDeadline } from "@/hooks/useVoucherClock";
import { formatPhp } from "@/lib/api";
import {
  issuedSurveyReward,
  rewardBadge,
  openUntilLine,
  surveyRoute,
  surveyView,
} from "@/lib/survey";
import { surveyRewardAmount } from "@/lib/promotions";
import { usePromotions } from "@/store/promotions";
import { useSurvey } from "@/store/survey";

/**
 * The post-order survey on the order screen (report 81CA4493).
 *
 * Three shapes, by where the survey stands:
 *
 * - **Offered**: a short card that says how long it takes, what the voucher
 *   is for, and until when it stays open. "Skip" is right there, because the
 *   survey is optional and saying so is what makes it feel optional.
 * - **Skipped**: one quiet row, so the survey can still be answered until it
 *   closes without asking again.
 * - **Sent**: one row of thanks, and the way back to the voucher's code.
 *
 * `primary` says whether this card may spend the screen's yellow: only when
 * no action zone above it already has. An issue window's "Everything is fine"
 * or a payment is the real next step; the survey waits its turn beneath it.
 *
 * The order screen reads the survey with the order (`useSurvey.load`); this
 * card only draws it. A failed read draws nothing — an optional survey is not
 * worth an error on somebody's order.
 */
export function SurveyCard({ orderId, primary }: { orderId: string; primary: boolean }) {
  const router = useRouter();
  const colors = useThemeColors();
  const survey = useSurvey((state) => state.surveys[orderId]);
  const busy = useSurvey((state) => state.busy[orderId] ?? null);
  const error = useSurvey((state) => state.errors[orderId] ?? null);
  const dismiss = useSurvey((state) => state.dismiss);
  const rewardMinor = usePromotions((state) => surveyRewardAmount(state.data));
  const { width } = useWindowDimensions();
  const stacked = useFontScale() * 202 + 104 > width;
  const now = useVoucherDeadline(survey?.expiresAt);
  const view = surveyView(survey?.orderId === orderId ? survey : null, now);
  if (!view) return null;

  const open = () => router.push(surveyRoute(orderId, "order") as Href);

  if (view.kind === "invite") {
    const reward = rewardBadge(view.survey, rewardMinor);
    const Answer = primary ? PrimaryButton : SecondaryButton;
    return (
      <View className="gg-card gap-3" testID="survey-card">
        <View className="gap-1">
          <View className="flex-row items-center gap-2">
            <PrintSticker name="receipt" size={28} />
            <Text className="flex-1 text-h3 text-text-primary">GRIDGO survey</Text>
          </View>
          <Text className="text-body text-text-secondary">3 questions · About 30 seconds</Text>
        </View>
        {reward ? (
          <View className="flex-row items-start gap-2">
            <PrintSticker name="gift" size={22} />
            <Text className="flex-1 text-caption text-text-secondary">{reward}</Text>
          </View>
        ) : null}
        <Text className="text-caption text-text-secondary">{openUntilLine(view.survey)}</Text>
        {error ? <Text className="text-caption text-error" accessibilityRole="alert">{error}</Text> : null}
        <View className={stacked ? "gap-1" : "flex-row items-center gap-3"}>
          <Answer label="Answer survey" accessibilityLabel="Answer the survey" onPress={open} disabled={busy != null} className={stacked ? undefined : "flex-1"} />
          <Pressable
            onPress={() => void dismiss(orderId)}
            disabled={busy != null}
            accessibilityRole="button"
            accessibilityLabel="Skip the survey"
            accessibilityState={{ disabled: busy != null }}
            className="gg-touch min-w-16 items-center justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : busy ? { opacity: 0.38 } : undefined)}
          >
            <Text className="text-button text-text-secondary">{busy === "dismissing" ? "Skipping…" : "Skip"}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const sent = view.kind === "sent";
  const issued = sent ? issuedSurveyReward(view.survey) : null;
  const title = sent ? "Survey sent. Thank you." : "Order survey";
  const detail = sent
    ? issued
      ? view.survey.rewardStatus === "founding_tester"
        ? `View your one-time ${formatPhp(issued.valueMinor)} Founding User voucher.`
        : `Your ${formatPhp(issued.valueMinor)} voucher is in your wallet.`
      : "Your answers reached GRIDGO."
    : `Skipped. You can still answer it. ${openUntilLine(view.survey)}.`;
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${title} ${detail}`}
      testID="survey-row"
      className="gg-card gg-touch flex-row items-center gap-3"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      {sent ? (
        <CircleCheck size={20} color={colors.success} strokeWidth={2} aria-hidden />
      ) : (
        <PrintSticker name="receipt" size={24} />
      )}
      <View className="flex-1 gap-0.5">
        <Text className="text-body font-medium text-text-primary">{title}</Text>
        <Text className="text-caption text-text-muted">{detail}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}
