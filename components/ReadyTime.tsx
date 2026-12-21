import { Text, View } from "react-native";

import { StatusChip } from "@/components/StatusChip";
import { nearReadyLine } from "@/lib/deadlineCalendar";
import { readyByDate, READY_TIME_EXPLANATION } from "@/lib/readyTime";

/**
 * Missing projections stay absent; a listing's press time is not a substitute.
 *
 * `early` is the order's `readyEarlyLabel`: printing already finished ahead of
 * time. It sits on the date it beat rather than replacing it, because the
 * promise still stands for delivery.
 */
export function ReadyTime({
  promiseBy,
  early,
  showExplanation = true,
  showNearLine = true,
  textColor,
}: {
  promiseBy?: string | null;
  early?: string | null;
  /** Set false in dense lists that show the ready-time note once above the list. */
  showExplanation?: boolean;
  showNearLine?: boolean;
  /** Override ink colour when drawn inside a `ProofTicket`. */
  textColor?: string;
}) {
  const date = readyByDate(promiseBy);
  const near = showNearLine ? nearReadyLine(promiseBy) : null;
  if (!date) return early ? <StatusChip tone="success" label={early} icon="clock-check" /> : null;
  return (
    <View className="gap-1">
      {early ? (
        <View className="flex-row">
          <StatusChip tone="success" label={early} icon="clock-check" />
        </View>
      ) : null}
      <Text className="text-body text-text-primary" style={textColor ? { color: textColor } : undefined}>
        Ready by {date}
      </Text>
      {/* Same-day work names its clock the way the calendar and match did. */}
      {near ? (
        <Text
          className="text-body font-medium text-text-primary"
          style={textColor ? { color: textColor } : undefined}
        >
          {near}
        </Text>
      ) : null}
      {showExplanation ? (
        <Text className="text-caption text-text-muted">{READY_TIME_EXPLANATION}</Text>
      ) : null}
    </View>
  );
}
