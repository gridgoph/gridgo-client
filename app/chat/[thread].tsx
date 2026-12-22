import { ChevronLeft } from "lucide-react-native";
import { View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { SupportChatConversation } from "@/components/SupportChatConversation";
import { useThemeColors } from "@/hooks/useTheme";
import { CHAT_LIST_ROUTE, chatOrderReference, chatThread, isChatThreadId } from "@/lib/chatThreads";

/**
 * One Operations conversation from history. Unknown peers used to name shops
 * and riders; those routes still say so. `ops` is the latest thread.
 */
export default function ChatThreadScreen() {
  const { thread: peer, orderRef } = useLocalSearchParams<{ thread?: string; orderRef?: string }>();
  const reference = chatOrderReference(orderRef);
  const router = useRouter();
  const colors = useThemeColors();
  const thread = chatThread(peer);

  const exitToChat = () => router.replace(CHAT_LIST_ROUTE);
  const headerEscape = !router.canGoBack() ? (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <Pressable
            onPress={exitToChat}
            accessibilityRole="button"
            accessibilityLabel="Back to chat"
            hitSlop={12}
            className="flex-row items-center gap-1 pr-3"
          >
            <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
        ),
      }}
    />
  ) : null;

  if (!thread) {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page pt-6">
          <EmptyState
            title="No such conversation"
            body="GRIDGO carries Operations. Open your chat history to pick one, or start a new chat."
            actionLabel="Open chat history"
            onAction={exitToChat}
          />
        </View>
      </Screen>
    );
  }

  return (
    <>
      {headerEscape}
      <SupportChatConversation
        key={`${peer}:${reference ?? ""}`}
        orderRef={reference}
        threadId={isChatThreadId(peer) ? peer : undefined}
        peerName={thread.name}
        peerRole={thread.role}
      />
    </>
  );
}
