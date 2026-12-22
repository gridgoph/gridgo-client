import { useCallback, useRef, useState } from "react";
import { Pressable } from "@/components/Pressable";
import { Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Plus } from "lucide-react-native";

import { QuickActionIcon } from "@/components/QuickActionIcon";
import { SkeletonBlock } from "@/components/Skeleton";
import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { chatOrderReference, chatThreadRoute } from "@/lib/chatThreads";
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
  const { width, fontScale } = useWindowDimensions();
  const orderRef = chatOrderReference(useLocalSearchParams<{ orderRef?: string }>().orderRef);
  const read = useRef(0);
  const launch = useRef(0);
  const inFlight = useRef(false);
  const colors = useThemeColors();
  const setUnreadCount = useSupportChatStore((s) => s.setUnreadCount);
  const [threads, setThreads] = useState<api.SupportChatThread[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const inHeader = Boolean(threads?.length) && width / fontScale >= 300;

  const load = useCallback(async () => {
    const ticket = ++read.current;
    setError(null);
    try {
      const me = await api.getSupportChatMe();
      if (read.current !== ticket) return;
      const rows = me.threads ?? (me.thread ? [me.thread] : []);
      setThreads(rows);
      setUnreadCount(
        me.unreadCount ?? rows.reduce((sum, row) => sum + (row.unreadCount || 0), 0),
      );
    } catch (err) {
      if (read.current === ticket) setError(userFacingError(err, "Check your connection and try again."));
    } finally {
      if (read.current === ticket) setLoading(false);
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
      return () => {
        ++read.current;
        ++launch.current;
        inFlight.current = false;
        setOpening(false);
        stream.close();
      };
    }, [load]),
  );

  const openNew = useCallback(async () => {
    if (inFlight.current) return;
    const ticket = ++launch.current;
    inFlight.current = true;
    setOpening(true);
    setOpenError(null);
    try {
      const opened = await api.openSupportChatThread();
      if (ticket === launch.current) router.push(chatThreadRoute(opened.thread.id, orderRef));
    } catch (err) {
      if (ticket === launch.current) setOpenError(userFacingError(err, "Check your connection and try again."));
    } finally {
      if (ticket === launch.current) {
        inFlight.current = false;
        setOpening(false);
      }
    }
  }, [orderRef, router]);

  const newChat = (
    <PrimaryButton
      label={opening ? "Opening…" : "New chat"}
      accessibilityLabel="New chat"
      onPress={openNew}
      disabled={opening}
      busy={opening}
    />
  );

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerRight: () => inHeader ? (
            <Pressable
              onPress={() => void openNew()}
              disabled={opening}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              accessibilityState={{ disabled: opening, busy: opening }}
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
          ) : null,
        }}
      />
      <ScrollView className="flex-1" contentContainerClassName="grow" keyboardShouldPersistTaps="handled">
        <View className="gg-page grow gap-4 pb-6 pt-3">
          {openError ? (
            <View accessibilityRole="alert" className="gap-1">
              <Text className="text-button text-error">Could not start a chat</Text>
              <Text className="text-body text-text-secondary">{openError}</Text>
            </View>
          ) : null}
          {error ? (
            <ErrorState
              label="Could not load chat"
              body={error}
              onRetry={() => {
                setLoading(true);
                void load();
              }}
            />
          ) : null}
          {error && !threads?.length ? newChat : null}
          {loading && !threads ? (
            <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel="Loading conversations">
              <SkeletonBlock className="h-20 w-full rounded-card" />
              <SkeletonBlock className="h-20 w-full rounded-card" />
            </View>
          ) : null}
          {!loading && !threads?.length && !error ? (
            <View className="grow items-center justify-center gap-3 pb-16 pt-6">
              <QuickActionIcon name="chat" size={64} disabled={false} />
              <Text className="text-center text-h2 font-bold text-text-primary" accessibilityRole="header">
                {orderRef ? "Ask about your order" : "Chat with Operations"}
              </Text>
              <Text className="text-center text-body text-text-secondary">
                {orderRef ? `Order #${orderRef}` : "Get help with a print or payment."}
              </Text>
              <View className="mt-2 w-full max-w-[256px]">
                {newChat}
              </View>
            </View>
          ) : null}
          {threads?.length ? (
            <View className="gap-2">
              {orderRef ? (
                <Text className="text-body text-text-secondary">Choose a chat for order #{orderRef}</Text>
              ) : null}
              {!inHeader ? newChat : null}
              {threads.map((thread) => {
                const preview = thread.lastMessagePreview?.trim() || "No messages yet";
                const when = thread.lastMessageAt ? formatRelativeTime(thread.lastMessageAt) : "";
                return (
                  <Pressable
                    key={thread.id}
                    onPress={() => router.push(chatThreadRoute(thread.id, orderRef))}
                    accessibilityRole="button"
                    accessibilityLabel={`Operations, ${preview}`}
                    accessibilityHint={thread.unreadCount ? `${thread.unreadCount} unread` : undefined}
                    className="gg-touch flex-row items-center gap-3 border-b border-outline-subtle py-3"
                    style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
                  >
                    <QuickActionIcon name="chat" size={42} disabled={false} />
                    <View className="min-w-0 flex-1 gap-1">
                      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <Text className="min-w-0 text-body-lg font-bold text-text-primary">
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
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}
