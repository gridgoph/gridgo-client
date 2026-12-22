import type { ReactNode } from "react";
import { Pressable } from "@/components/Pressable";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { Send, X, type LucideIcon } from "lucide-react-native";

import { TextField } from "@/components/form/TextField";
import { useThemeColors } from "@/hooks/useTheme";

/**
 * Shared by Operations, rider and print shop conversations.
 */
export function OrderChatComposer({
  draft,
  onChangeDraft,
  onSend,
  onAttach,
  sending,
  maxLength,
  placeholder,
  fieldLabel,
  attachIcon: AttachIcon,
  attachLabel,
  pendingSummary,
  pendingPhotos,
  clearPendingLabel,
  onClearPending,
  pendingNote,
}: {
  draft: string;
  onChangeDraft: (text: string) => void;
  onSend: () => void;
  onAttach: () => void;
  sending: boolean;
  maxLength: number;
  placeholder: string;
  fieldLabel: string;
  attachIcon: LucideIcon;
  attachLabel: string;
  /** What is attached and not yet sent, or null when nothing is. */
  pendingSummary: string | null;
  pendingPhotos?: readonly { uri: string }[];
  clearPendingLabel: string;
  onClearPending: () => void;
  /** Who will see the attachments, said while there are some. */
  pendingNote?: ReactNode;
}) {
  const colors = useThemeColors();
  const canSend = !sending && Boolean(draft.trim() || pendingSummary);

  return (
    <>
      {pendingSummary ? (
        <View className="flex-row items-center gap-2">
          {pendingPhotos?.slice(0, 3).map(({ uri }, index) => (
            <Image key={index} source={{ uri }} className="h-11 w-11 rounded-field bg-surface-variant" resizeMode="contain" aria-hidden />
          ))}
          <Text className="min-w-0 flex-1 text-caption text-text-secondary" numberOfLines={1}>
            {pendingSummary}
          </Text>
          <Pressable
            onPress={onClearPending}
            disabled={sending}
            accessibilityRole="button"
            accessibilityLabel={clearPendingLabel}
            className="gg-touch h-11 w-11 items-center justify-center"
          >
            <X size={16} color={colors.textMuted} strokeWidth={2} aria-hidden />
          </Pressable>
        </View>
      ) : null}
      {pendingSummary ? pendingNote : null}

      <View className="flex-row items-end gap-2">
        <Pressable
          onPress={onAttach}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel={attachLabel}
          accessibilityState={{ disabled: sending }}
          className="gg-touch h-12 w-12 items-center justify-center rounded-pill border border-outline-subtle bg-surface"
          style={({ pressed }) => ({ opacity: sending ? 0.38 : pressed ? 0.7 : 1 })}
        >
          <AttachIcon size={22} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        </Pressable>
        <View className="min-w-0 flex-1">
          <TextField
            value={draft}
            onChangeText={onChangeDraft}
            placeholder={placeholder}
            accessibilityLabel={fieldLabel}
            multiline
            maxLength={maxLength}
            composer
            multilineMinHeight={48}
            editable={!sending}
            returnKeyType="send"
            onSubmitEditing={onSend}
          />
        </View>
        <Pressable
          onPress={onSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend, busy: sending }}
          className="gg-touch h-12 w-12 items-center justify-center rounded-pill"
          style={({ pressed }) => ({
            backgroundColor: canSend ? colors.actionYellow : colors.surfaceVariant,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          {sending ? (
            <ActivityIndicator color={colors.textSecondary} />
          ) : (
            <Send size={21} color={canSend ? colors.actionYellowOn : colors.textSecondary} strokeWidth={2} aria-hidden />
          )}
        </Pressable>
      </View>
    </>
  );
}
