import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";

/**
 * The short corner points to the sender, even without the colour cue.
 */
export function OrderChatBubble({
  mine,
  body,
  attachments,
  caption,
  spokenBy,
  children,
}: {
  mine: boolean;
  /** Empty when an attachment is the whole message. */
  body: string;
  attachments?: ReactNode[];
  caption?: string;
  /** Two-party chat can identify each sender without repeating a visible label. */
  spokenBy?: string;
  /** Under the caption: a note about the message, or what to do with it. */
  children?: ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View className={mine ? "max-w-[84%] items-end self-end" : "max-w-[84%] items-start self-start"}>
      <View
        className="rounded-card px-3.5 py-2.5"
        style={{
          backgroundColor: mine ? colors.actionYellowSoft : colors.surface,
          borderBottomRightRadius: mine ? 4 : 16,
          borderBottomLeftRadius: mine ? 16 : 4,
          borderWidth: mine ? 0 : 1,
          borderColor: colors.outlineSubtle,
        }}
      >
        {body ? (
          <Text selectable accessibilityLabel={spokenBy ? `${spokenBy}. ${body}` : undefined} className="text-body text-text-primary">
            {body}
          </Text>
        ) : null}
        {attachments?.map((attachment, index) => (
          <View key={index} className={body || index > 0 ? "mt-2" : undefined}>
            {attachment}
          </View>
        ))}
      </View>
      {caption ? <Text className="mt-1 px-1 text-caption text-text-secondary">{caption}</Text> : null}
      {children}
    </View>
  );
}
