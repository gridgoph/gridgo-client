import { CalendarDays } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Keyboard, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { DeadlineCalendar } from "@/components/DeadlineCalendar";
import { Screen } from "@/components/Screen";
import { useThemeColors } from "@/hooks/useTheme";
import { latestDeadline } from "@/lib/deadline";
import { monthGrid, monthKeyOf, openMonth, shiftMonth } from "@/lib/deadlineCalendar";
import { serverNow } from "@/lib/serverClock";
import { dateInput, dateWords, validDate } from "@/lib/serviceOrder";

type Props = { value: string; onChange: (date: string) => void };

// A proposed Manila day, not a confirmed production slot.
export function RequestDate({ label, value, onChange }: Props & { label: string }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={label}
        accessibilityValue={{ text: dateWords(value) || "Choose date" }}
        className="gg-select" accessibilityState={{ expanded: open }}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}>
        <CalendarDays size={18} color={colors.textSecondary} />
        <Text className="flex-1 text-body text-text-primary">{dateWords(value) || "Choose date"}</Text>
      </Pressable>
      {open && <DateCalendar value={value} onChange={onChange} close={() => setOpen(false)} />}
    </>
  );
}

export function DateCalendar({ value, onChange, close, minDate }: Props & { close: () => void; minDate?: string }) {
  const now = serverNow();
  const today = dateInput(now.toISOString());
  const earliest = minDate && minDate > today ? minDate : today;
  const limit = dateInput(latestDeadline(now).toISOString());
  // If a shop can only start beyond the usual window, allow its first available day.
  const latest = earliest > limit ? earliest : limit;
  const [month, setMonth] = useState(() => {
    const start = validDate(value) && value >= earliest && value <= latest ? value : earliest;
    return new Date(start + "T12:00:00");
  });
  const daysFor = useCallback((which: Date) => monthGrid({
    month: which,
    availability: openMonth(which),
    now: new Date(today + "T12:00:00"),
  }).map((day) => day.dayKey < earliest || day.dayKey > latest
    ? { ...day, choice: "past" as const, selectable: false }
    : day), [today, earliest, latest]);
  return (
    <Modal visible onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Screen>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <View className="flex-row items-center justify-between">
              <Text className="flex-1 text-h3 font-bold text-text-primary">Propose a date</Text>
              <Pressable accessibilityRole="button" onPress={close} className="gg-touch justify-center px-3">
                <Text className="text-button text-text-primary">Cancel</Text>
              </Pressable>
            </View>
            <DeadlineCalendar
              proposal
              daysFor={daysFor}
              month={month}
              selectedDayKey={value || null}
              canStepBack={monthKeyOf(month) > earliest.slice(0, 7)}
              canStepForward={monthKeyOf(month) < latest.slice(0, 7)}
              onStepMonth={(step) => setMonth((current) => shiftMonth(current, step))}
              onSelectDay={(day) => {
                if (!day.selectable || day.dayKey < earliest || day.dayKey > latest || !validDate(day.dayKey)) return;
                onChange(day.dayKey);
                close();
              }}
            />
          </ScrollView>
        </Screen>
      </GestureHandlerRootView>
    </Modal>
  );
}
