import { CalendarDays } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Keyboard, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { DeadlineCalendar } from "@/components/DeadlineCalendar";
import { Screen } from "@/components/Screen";
import { useThemeColors } from "@/hooks/useTheme";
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
        className="gg-field flex-row items-center gap-2 px-3"
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}>
        <CalendarDays size={18} color={colors.textSecondary} />
        <Text className="flex-1 text-body text-text-primary">{dateWords(value) || "Choose date"}</Text>
      </Pressable>
      {open && <DateCalendar value={value} onChange={onChange} close={() => setOpen(false)} />}
    </>
  );
}

export function DateCalendar({ value, onChange, close }: Props & { close: () => void }) {
  const today = dateInput(serverNow().toISOString());
  const [month, setMonth] = useState(() => new Date((validDate(value) ? value : today) + "T12:00:00"));
  const daysFor = useCallback((which: Date) => monthGrid({
    month: which, availability: openMonth(which), now: new Date(today + "T12:00:00"),
  }), [today]);
  return (
    <Modal visible onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Screen>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <View className="flex-row items-center justify-between">
              <Text className="text-h3 font-bold text-text-primary">Propose a date</Text>
              <Pressable accessibilityRole="button" onPress={close} className="gg-touch justify-center">
                <Text className="text-button text-text-primary">Cancel</Text>
              </Pressable>
            </View>
            <DeadlineCalendar
              proposal
              daysFor={daysFor}
              month={month}
              selectedDayKey={value || null}
              canStepBack={monthKeyOf(month) > today.slice(0, 7)}
              canStepForward
              onStepMonth={(step) => setMonth((current) => shiftMonth(current, step))}
              onSelectDay={(day) => {
                if (!day.selectable || !validDate(day.dayKey)) return;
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
