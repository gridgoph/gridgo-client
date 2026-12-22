import type { Ref } from "react";
import { TextInput, type TextInputProps } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";

type Props = {
  inputRef?: Ref<TextInput>;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  accessibilityLabel: string;
  multiline?: boolean;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  returnKeyType?: TextInputProps["returnKeyType"];
  maxLength?: number;
  autoFocus?: boolean;
  selectTextOnFocus?: boolean;
  editable?: boolean;
  /** Defaults to 96; larger multiline destinations may preserve their composition. */
  multilineMinHeight?: number;
  /** Keep long message drafts scrollable above the keyboard. */
  composer?: boolean;
  /** Lets the OS offer the right keyboard and the right autofill. */
  keyboardType?: TextInputProps["keyboardType"];
  textContentType?: TextInputProps["textContentType"];
  secureTextEntry?: boolean;
  autoCorrect?: boolean;
  onSubmitEditing?: TextInputProps["onSubmitEditing"];
  /** So a form can hold its reason back until the field is left. */
  onBlur?: TextInputProps["onBlur"];
  onFocus?: TextInputProps["onFocus"];
  /** Red outline while the value is missing or invalid. */
  invalid?: boolean;
};

/**
 * Free text, where the content genuinely is free text: a job title, a street
 * line, a note. Anything the platform already defines uses a picker instead.
 */
export function TextField({
  inputRef,
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  multiline,
  autoCapitalize = "sentences",
  returnKeyType,
  maxLength,
  autoFocus,
  selectTextOnFocus,
  editable,
  multilineMinHeight = 96,
  composer = false,
  keyboardType,
  textContentType,
  secureTextEntry,
  autoCorrect,
  onSubmitEditing,
  onBlur,
  onFocus,
  invalid = false,
}: Props) {
  const colors = useThemeColors();
  const shell = multiline ? "gg-field h-auto py-3" : "gg-field";
  return (
    <TextInput
      ref={inputRef}
      className={invalid ? `${shell} border-error` : shell}
      style={{
        paddingStart: 16,
        paddingEnd: 16,
        includeFontPadding: false,
        textAlignVertical: multiline ? "top" : "center",
        ...(multiline ? { minHeight: multilineMinHeight } : {}),
        ...(composer ? { borderRadius: 24, maxHeight: 128, textAlignVertical: "center" as const } : {}),
      }}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      multiline={multiline}
      autoCapitalize={autoCapitalize}
      returnKeyType={returnKeyType}
      maxLength={maxLength}
      autoFocus={autoFocus}
      selectTextOnFocus={selectTextOnFocus}
      editable={editable}
      keyboardType={keyboardType}
      textContentType={textContentType}
      secureTextEntry={secureTextEntry}
      autoCorrect={autoCorrect}
      submitBehavior={multiline && returnKeyType === "next" && onSubmitEditing ? "submit" : undefined}
      onSubmitEditing={onSubmitEditing}
      onFocus={onFocus}
      onBlur={onBlur}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
