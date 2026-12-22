import { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { X } from "lucide-react-native";

import { ChatPhoto } from "@/components/ChatPhoto";
import { Pressable } from "@/components/Pressable";
import { PrintSticker } from "@/components/PrintSticker";
import { useThemeColors } from "@/hooks/useTheme";
import type { SupportChatMessage } from "@/lib/api";
import { formatTimelineStamp } from "@/lib/relativeTime";

/** Search the complete, already-authorized conversation. Neither a query nor a photo list needs another read. */
export function ConversationDetails({
  name,
  subtitle,
  messages,
  onDelete,
}: {
  name: string;
  subtitle: string;
  messages: SupportChatMessage[];
  onDelete: () => void;
}) {
  const colors = useThemeColors();
  const [text, setText] = useState("");
  const query = text.trim().toLowerCase();
  const matches = query ? messages.filter((entry) => entry.body?.toLowerCase().includes(query)).reverse() : [];
  const photos = query ? [] : messages.flatMap((entry) => entry.attachments ?? []).reverse();

  return (
    <ScrollView
      className="flex-1"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerClassName="gap-4 pb-6 pt-3"
    >
      <Text className="text-body text-text-secondary">{subtitle}</Text>
      <View className="min-h-12 flex-row items-center gap-2 rounded-field border border-outline bg-surface pl-3 pr-1">
        <PrintSticker name="search" size={22} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search this chat"
          accessibilityLabel="Search this chat"
          accessibilityRole="search"
          returnKeyType="search"
          autoCorrect={false}
          className="min-h-11 min-w-0 flex-1 text-body text-text-primary"
          placeholderTextColor={colors.textMuted}
        />
        {text ? (
          <Pressable
            onPress={() => setText("")}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            className="gg-touch h-11 w-11 items-center justify-center"
          >
            <X size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          </Pressable>
        ) : null}
      </View>

      {query ? (
        <View>
          <Text className="text-body font-medium text-text-secondary" accessibilityLiveRegion="polite">
            {matches.length === 0 ? "No messages match that search." : matches.length === 1 ? "1 result" : `${matches.length} results`}
          </Text>
          {matches.map((message) => (
            <View key={message.id} className="gap-1 border-b border-outline-subtle py-3">
              <Text className="text-caption text-text-secondary">
                {message.mine ? "You" : name} · {formatTimelineStamp(message.createdAt)}
              </Text>
              <Text className="text-body text-text-primary" selectable>{message.body}</Text>
            </View>
          ))}
        </View>
      ) : (
        <>
          <View className="gap-2">
            <Text className="text-body-lg font-bold text-text-primary" accessibilityRole="header">Shared photos</Text>
            {photos.length ? (
              <View className="flex-row flex-wrap gap-2">
                {photos.map((attachment, index) => (
                  <View key={`${attachment.fileId}:${index}`} className="w-[48%]">
                    <ChatPhoto attachment={attachment} fill />
                  </View>
                ))}
              </View>
            ) : (
              <Text className="text-body text-text-secondary">No photos in this chat yet.</Text>
            )}
          </View>
          <Pressable
            onPress={onDelete}
            accessibilityRole="button"
            accessibilityLabel="Delete chat"
            className="gg-touch min-h-12 justify-center border-t border-outline-subtle py-3"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="text-body text-error">Delete chat</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}
