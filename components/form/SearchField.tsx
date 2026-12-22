import { X } from "lucide-react-native";
import { useState } from "react";
import { TextInput, View, type TextStyle } from "react-native";

import { Pressable } from "@/components/Pressable";
import { PrintSticker } from "@/components/PrintSticker";
import { useThemeColors } from "@/hooks/useTheme";

type Props = {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
};

// Keep the control's dimensions stable when the keyboard or clear button appears.
export function SearchField({ label, placeholder = label, value, onChange, maxLength }: Props) {
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  return (
    <View className="flex-row items-center gap-2 rounded-pill border border-outline bg-surface px-3">
      <PrintSticker name="search" size={23} />
      <TextInput
        className="min-h-12 min-w-0 flex-1 text-body text-text-primary"
        style={NO_NATIVE_OUTLINE}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={maxLength}
        returnKeyType="search"
      />
      {value ? (
        <Pressable
          onPress={() => onChange("")}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          className="gg-touch -mr-3 items-center justify-center"
        >
          <X size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
        </Pressable>
      ) : null}
      {focused ? <View pointerEvents="none" className="absolute -inset-px rounded-pill border-2 border-accent" /> : null}
    </View>
  );
}

const NO_NATIVE_OUTLINE = { outlineStyle: "none" } as unknown as TextStyle;
