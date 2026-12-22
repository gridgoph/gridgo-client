import { router } from "expo-router";
import { useRef, useState } from "react";
import { Text, type TextInput, View } from "react-native";

import { EmptyState } from "@/components/EmptyState";
import { FormScreen } from "@/components/FormScreen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { CalendarDateField } from "@/components/form/CalendarDateField";
import { FormField } from "@/components/form/FormField";
import { isCalendarDate, manilaToday } from "@/lib/calendarDay";
import { customRangeProblem, ORGANIZATIONS_ROUTE, periodRange } from "@/lib/organization";
import { leaveToTab } from "@/lib/tabReturn";
import { useIsApprovedOrganization } from "@/store/organization";
import { useStatements } from "@/store/statements";

/** Closed orders on both selected Manila dates count, even from a phone in another zone. */
export default function StatementPeriodScreen() {
  const approved = useIsApprovedOrganization();
  const today = manilaToday();
  const [from, setFrom] = useState(() => useStatements.getState().customFrom || `${today.slice(0, 8)}01`);
  const [to, setTo] = useState(() => useStatements.getState().customTo || today);
  const [tried, setTried] = useState(false);
  const start = useRef<TextInput>(null);
  const end = useRef<TextInput>(null);
  const problem = customRangeProblem(from, to);
  const invalid = "Check this date. Use YYYY-MM-DD.";
  const fromError = tried && !isCalendarDate(from) ? invalid : null;
  const toError = !tried || !problem ? null : !isCalendarDate(to) ? invalid : fromError ? null : problem;

  if (!approved) {
    return (
      <FormScreen>
        <View className="gg-page pt-4">
          <EmptyState title="Organization statements" body="Sign in with an approved organization account."
            actionLabel="Go to Account" onAction={() => leaveToTab(router, "/(tabs)/account")} />
        </View>
      </FormScreen>
    );
  }

  function show() {
    setTried(true);
    if (problem) {
      (isCalendarDate(from) ? end : start).current?.focus();
      return;
    }
    useStatements.getState().setCustom({ from, to });
    leaveToTab(router, ORGANIZATIONS_ROUTE);
  }

  return (
    <FormScreen>
      <View className="gg-page gap-5 pb-8 pt-4">
        <View className="gap-1">
          <Text className="text-h2 text-text-primary" accessibilityRole="header">Closed orders</Text>
          <Text className="text-body text-text-secondary">Choose up to 366 days, including both dates. Manila time.</Text>
        </View>
        <FormField label="From" error={fromError}>
          <CalendarDateField inputRef={start} value={from} onChange={setFrom} invalid={!!fromError}
            accessibilityLabel="From" onNext={() => end.current?.focus()} />
        </FormField>
        <FormField label="To" error={toError}>
          <CalendarDateField inputRef={end} value={to} onChange={setTo} invalid={!!toError} accessibilityLabel="To" />
        </FormField>
        <View className="gap-3">
          {!problem ? <Text className="text-center text-body font-medium text-text-primary">{periodRange(from, to)}</Text> : null}
          <PrimaryButton label="Show statement" onPress={show} />
        </View>
      </View>
    </FormScreen>
  );
}
