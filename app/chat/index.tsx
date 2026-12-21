import { useCallback, useState } from "react";
import { Pressable } from "@/components/Pressable";
import { Platform, ScrollView, Text, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { Plus } from "lucide-react-native";

import { QuickActionIcon } from "@/components/QuickActionIcon";
import { SkeletonBlock } from "@/components/Skeleton";
import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { chatThreadRoute } from "@/lib/chatThreads";
import { userFacingError } from "@/lib/copy";
import { formatRelativeTime } from "@/lib/relativeTime";
import { openSupportChatStream } from "@/lib/supportChatStream";
import { useSupportChatStore } from "@/store/supportChat";

/**
 * History of this client's conversations with Operations, plus New chat.
 * The composer lives on the thread — this screen is how you find one.
 */
export default function ChatHistoryScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const setUnreadCount = useSupportChatStore((s) => s.setUnreadCount);
  const [threads, setThreads] = useState<api.SupportChatThread[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const me = await api.getSupportChatMe();
      const rows = me.threads ?? (me.thread ? [me.thread] : []);
      setThreads(rows);
      setUnreadCount(
        me.unreadCount ?? rows.reduce((sum, row) => sum + (row.unreadCount || 0), 0),
      );
    } catch (err) {
      setThreads(null);
      setError(userFacingError(err, "Could not load chat history. Check this phone’s connection and try again."));
    } finally {
      setLoading(false);
    }
  }, [setUnreadCount]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const stream = openSupportChatStream({
        onEvent: () => {
          void load();
        },
      });
      return () => stream.close();
    }, [load]),
  );

  const openNew = useCallback(async () => {
    if (opening) return;
    setOpening(true);
    try {
      const opened = await api.openSupportChatThread();
      router.push(chatThreadRoute(opened.thread.id));
    } catch (err) {
      setError(userFacingError(err, "Could not start a new chat. Try again."));
    } finally {
      setOpening(false);
    }
  }, [opening, router]);

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => void openNew()}
              disabled={opening}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              accessibilityState={{ disabled: opening }}
              className="gg-touch justify-center"
              style={({ pressed }) => ({
                marginEnd: Platform.OS === "ios" ? 0 : 16,
                opacity: opening ? 0.38 : pressed ? 0.75 : 1,
              })}
            >
              <View className="min-h-9 flex-row items-center gap-1 rounded-pill bg-action-yellow px-3">
                <Plus size={17} color={colors.actionYellowOn} strokeWidth={2.25} aria-hidden />
                <Text className="text-body font-bold text-action-yellow-on">New chat</Text>
              </View>
            </Pressable>
          ),
        }}
      />
      <ScrollView className="flex-1" keyboardShouldPersistTaps="handled">
        <View className="gg-page gap-4 pb-6 pt-3">
          {error && !threads ? (
            <ErrorState
              label="Could not load chat"
              body={error}
              onRetry={() => {
                setLoading(true);
                void load();
              }}
            />
          ) : loading && !threads ? (
            <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel="Loading conversations">
              <SkeletonBlock className="h-20 w-full rounded-card" />
              <SkeletonBlock className="h-20 w-full rounded-card" />
            </View>
          ) : !threads?.length ? (
            <View className="items-center gap-2 px-4 pt-16">
              <QuickActionIcon name="chat" size={60} disabled={false} />
              <Text className="text-h3 font-bold text-text-primary">Chat with Operations</Text>
              <Text className="text-center text-body text-text-secondary">
                Start a new chat to ask about a print or payment.
              </Text>
            </View>
          ) : (
            <View className="gap-2">
              {threads.map((thread) => {
                const preview = thread.lastMessagePreview?.trim() || "No messages yet";
                const when = thread.lastMessageAt ? formatRelativeTime(thread.lastMessageAt) : "";
                return (
                  <Pressable
                    key={thread.id}
                    onPress={() => router.push(chatThreadRoute(thread.id))}
                    accessibilityRole="button"
                    accessibilityLabel={`Operations, ${preview}`}
                    accessibilityHint={thread.unreadCount ? `${thread.unreadCount} unread` : undefined}
                    className="gg-touch flex-row items-center gap-3 border-b border-outline-subtle py-3"
                    style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
                  >
                    <QuickActionIcon name="chat" size={42} disabled={false} />
                    <View className="min-w-0 flex-1 gap-1">
                      <View className="flex-row items-center justify-between gap-3">
                        <Text className="min-w-0 shrink text-body-lg font-bold text-text-primary" numberOfLines={1}>
                          Operations
                        </Text>
                        {when ? (
                          <Text className="text-caption text-text-secondary">{when}</Text>
                        ) : null}
                      </View>
                      <View className="flex-row items-center justify-between gap-3">
                        <Text className="min-w-0 flex-1 text-body text-text-secondary" numberOfLines={2}>
                          {preview}
                        </Text>
                        {thread.unreadCount > 0 ? (
                          <View className="min-h-6 min-w-6 items-center justify-center rounded-pill bg-action-yellow px-1.5">
                            <Text className="text-caption font-bold text-action-yellow-on">{thread.unreadCount}</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
              {error ? (
                <SecondaryButton label="Try again" onPress={() => void load()} />
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
