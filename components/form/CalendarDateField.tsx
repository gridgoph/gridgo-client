import { type Ref, useState } from "react";
import { Keyboard, Platform, ScrollView, Text, type TextInput, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { Sheet } from "@/components/Sheet";
import { TextField } from "@/components/form/TextField";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import { calendarDayFromPicker, formatDateTyping, localPickerDay } from "@/lib/calendarDay";
import { getDateTimePickerNative } from "@/lib/nativeModules";

type Props = {
  value: string;
  onChange: (day: string) => void;
  accessibilityLabel: string;
  invalid?: boolean;
  inputRef?: Ref<TextInput>;
  onNext?: () => void;
  editable?: boolean;
  minimumDay?: string;
  maximumDay?: string;
};

/** Date only. The number pad also works on older builds without the native picker. */
export function CalendarDateField({
  value, onChange, accessibilityLabel, invalid, inputRef, onNext, editable = true, minimumDay, maximumDay,
}: Props) {
  const theme = useThemeName();
  const colors = useThemeColors();
  const picker = getDateTimePickerNative();
  const NativeDate = picker?.default;
  const [draft, setDraft] = useState<Date | null>(null);
  const [fallback, setFallback] = useState(false);
  const hasCalendar = Platform.OS === "ios" ? !!NativeDate : Platform.OS === "android" && !!picker?.DateTimePickerAndroid;
  const minimumDate = minimumDay ? localPickerDay(minimumDay) : undefined;
  const maximumDate = maximumDay ? localPickerDay(maximumDay) : undefined;
  const pickedDay = localPickerDay(value);
  const initial = minimumDate && pickedDay < minimumDate ? minimumDate :
    maximumDate && pickedDay > maximumDate ? maximumDate : pickedDay;
  const open = () => {
    if (!editable) return;
    Keyboard.dismiss();
    if (Platform.OS === "ios") {
      setDraft(initial);
      return;
    }
    picker?.DateTimePickerAndroid?.open({
      mode: "date",
      value: initial,
      minimumDate,
      maximumDate,
      onValueChange: (_event, picked) => onChange(calendarDayFromPicker(picked)),
      onError: () => setFallback(true),
    });
  };

  return (
    <>
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <TextField
            inputRef={inputRef}
            value={value}
            onChangeText={(next) => onChange(formatDateTyping(next))}
            accessibilityLabel={accessibilityLabel}
            invalid={invalid}
            editable={editable}
            placeholder="YYYY-MM-DD"
            selectTextOnFocus
            keyboardType="number-pad"
            autoCorrect={false}
            maxLength={10}
            returnKeyType={onNext ? "next" : "done"}
            onSubmitEditing={onNext}
          />
        </View>
        {hasCalendar && !fallback && editable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open calendar for ${accessibilityLabel}`}
            accessibilityValue={value ? { text: value } : undefined}
            onPress={open}
            className="h-12 w-12 items-center justify-center rounded-field border border-outline bg-surface"
          >
            <PrintSticker name="events" size={30} />
          </Pressable>
        ) : null}
      </View>
      {fallback ? <Text className="text-caption text-text-secondary" accessibilityRole="alert">Enter the date as YYYY-MM-DD.</Text> : null}
      {Platform.OS === "ios" && NativeDate ? (
        <Sheet title={accessibilityLabel} open={!!draft} onClose={() => setDraft(null)} maxHeightRatio={0.9}>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 12, gap: 12 }}>
            <NativeDate
              mode="date"
              display="inline"
              themeVariant={theme}
              accentColor={colors.textPrimary}
              value={draft ?? initial}
              minimumDate={minimumDate}
              maximumDate={maximumDate}
              onValueChange={(_event, picked) => setDraft(picked)}
            />
            <PrimaryButton label="Use date" disabled={!draft || !editable} onPress={() => {
              if (draft && editable) onChange(calendarDayFromPicker(draft));
              setDraft(null);
            }} />
          </ScrollView>
        </Sheet>
      ) : null}
    </>
  );
}
