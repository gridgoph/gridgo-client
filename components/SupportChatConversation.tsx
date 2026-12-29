import { Fragment, useCallback, useContext, useEffect, useState } from "react";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import {
  Alert,
  BackHandler,
  Keyboard,
  ScrollView,
  Text,
  View,
} from "react-native";
import { ImagePlus } from "lucide-react-native";

import { ChatAvatar } from "@/components/ChatAvatar";
import { ChatPhoto } from "@/components/ChatPhoto";
import { ConversationDetails } from "@/components/ConversationDetails";
import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { ChatIntro } from "@/components/OrderChatState";
import { ChatTitle } from "@/components/ChatTitle";
import { OrderChatBubble } from "@/components/OrderChatBubble";
import { OrderChatComposer } from "@/components/OrderChatComposer";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { formatTimelineStamp } from "@/lib/relativeTime";
import * as api from "@/lib/api";
import { useChatDraft } from "@/hooks/useChatDraft";
import { useChatTranscriptEnd } from "@/hooks/useChatTranscriptEnd";
import { useSupportConversation } from "@/hooks/useSupportConversation";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock } from "@/components/Skeleton";
import { SUPPORT_CHAT_IMAGE_PURPOSE } from "@/lib/chatImages";
import { useSupportChatStore } from "@/store/supportChat";
import { userFacingError } from "@/lib/copy";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";

type ConversationProps = {
  threadId?: string;
  orderRef?: string;
  peerName?: string;
  peerRole?: string;
};

export function SupportChatConversation(props: ConversationProps) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const router = useRouter();
  return <Conversation {...props} focused={focused} router={router} />;
}

// The update screen replaces the navigator. Mount only the conversation,
// without thread administration, redirects or a draft from another route.
export function UpdateSupportConversation() {
  return <Conversation focused />;
}

function Conversation({
  threadId, orderRef, peerName = "Operations", peerRole = "GRIDGO support", focused, router,
}: ConversationProps & { focused: boolean; router?: ReturnType<typeof useRouter> }) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const { listRef, trackEnd, keepEndInView, keepEndOnGrow, followNewMessages, jumpToEnd } = useChatTranscriptEnd();
  const [newReply, setNewReply] = useState(false);
  const onReply = useCallback(() => {
    if (!followNewMessages(true)) setNewReply(true);
  }, [followNewMessages]);
  const { activeId, messages, loading, error, retry, append } = useSupportConversation(threadId, onReply, focused);
  const { draft, setDraft, pending, clearPending, sending, sendError, attach, send } =
    useChatDraft(SUPPORT_CHAT_IMAGE_PURPOSE, router ? useSupportChatStore.getState().opener ?? (orderRef ? `Order #${orderRef} ` : "") : "");
  // Used once: the next conversation starts empty.
  useEffect(() => { if (router) useSupportChatStore.getState().setOpener(null); }, [router]);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (!detailsOpen) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setDetailsOpen(false);
      return true;
    });
    return () => back.remove();
  }, [detailsOpen]);

  function sendMessage() {
    void send(async (body, fileIds) => {
      const posted = fileIds.length
        ? await api.sendSupportChatMessage(body, activeId, { attachmentFileIds: fileIds })
        : await api.sendSupportChatMessage(body, activeId);
      append(posted.message);
      setNewReply(false);
      jumpToEnd();
    }, (err) => userFacingError(err, "Couldn’t send. Try again."));
  }

  const removeChat = useCallback(() => {
    if (!activeId || !router) return;
    Alert.alert(
      "Delete chat?",
      "This removes all messages and photos for everyone in this chat.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void api.deleteSupportChatThread(activeId)
              .then(() => router.canGoBack() ? router.back() : router.replace("/chat"))
              .catch((err) => {
                Alert.alert("Couldn’t delete chat", userFacingError(err, "Try again in a moment."));
              });
          },
        },
      ],
    );
  }, [activeId, router]);

  return (
    <Screen edges={["bottom"]}>
      {router && <Stack.Screen
        options={{
          headerTitle: () => (
            <ChatTitle
              icon="chat"
              name={peerName}
              expanded={detailsOpen}
              onDetails={activeId && !error && !loading ? () => {
                Keyboard.dismiss();
                setDetailsOpen((open) => !open);
              } : undefined}
            />
          ),
        }}
      />}
      <KeyboardAvoidingView
        behavior="padding"
        automaticOffset={!router}
        keyboardVerticalOffset={router ? headerHeight : 0}
        style={{ flex: 1 }}
      >
        <View className="gg-page flex-1 gap-3 pb-2 pt-1">
          {loading ? (
            <View className="gap-3 pt-4" accessible accessibilityLabel="Loading chat" accessibilityState={{ busy: true }}>
              <SkeletonBlock className="h-14 w-2/3 rounded-card" />
              <SkeletonBlock className="h-14 w-1/2 self-end rounded-card" />
            </View>
          ) : error ? (
            <ScrollView className="flex-1" contentContainerClassName="pt-4 pb-6">
              <ErrorState label="Could not load chat" body={error} onRetry={retry} />
            </ScrollView>
          ) : detailsOpen ? (
            <ConversationDetails name={peerName} subtitle={peerRole} messages={messages} onDelete={removeChat} />
          ) : (
            <>
              <ScrollView
                ref={listRef}
                testID="support-chat-transcript"
                className="flex-1"
                contentContainerClassName={messages.length ? "grow justify-end gap-3 pb-2" : "grow justify-center gap-3 pb-2"}
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={keepEndOnGrow}
                onScroll={(event) => {
                  if (trackEnd(event) && newReply) setNewReply(false);
                }}
                scrollEventThrottle={32}
                onLayout={keepEndInView}
              >
                {messages.length === 0 ? (
                  <ChatIntro title="How can we help?" body="Send a message or share a photo. Operations will reply here." />
                ) : (
                  messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const at = new Date(message.createdAt);
                    const last = previous && new Date(previous.createdAt);
                    const showTime = !last || at.toDateString() !== last.toDateString()
                      || at.getTime() - last.getTime() >= 15 * 60_000;
                    const stamp = formatTimelineStamp(at);
                    return (
                      <Fragment key={message.id}>
                        {showTime ? (
                          <Text className="py-1 text-center text-caption text-text-secondary">{stamp}</Text>
                        ) : null}
                        <View className={message.mine ? "flex-row justify-end" : "flex-row items-end gap-2"}>
                          {message.mine ? null : message.senderImageUrl ? (
                            <ChatAvatar name={peerName} imageUrl={message.senderImageUrl} />
                          ) : (
                            <QuickActionIcon name="chat" size={28} disabled={false} />
                          )}
                          <OrderChatBubble
                            mine={message.mine}
                            body={message.body}
                            spokenBy={`${message.mine ? "You" : peerName}, ${stamp}`}
                            attachments={message.attachments?.map((attachment) => (
                              <ChatPhoto key={attachment.fileId} attachment={attachment} />
                            ))}
                          />
                        </View>
                      </Fragment>
                    );
                  })
                )}
              </ScrollView>
              {newReply ? (
                <SecondaryButton label="See new messages" onPress={() => {
                  setNewReply(false);
                  jumpToEnd();
                }} />
              ) : null}
              {sendError ? (
                <Text className="text-caption text-error" accessibilityRole="alert" accessibilityLiveRegion="polite">
                  {sendError}
                </Text>
              ) : null}
              <OrderChatComposer
                draft={draft}
                onChangeDraft={setDraft}
                onSend={sendMessage}
                onAttach={() => void attach()}
                sending={sending}
                maxLength={4000}
                placeholder="Write to Operations"
                fieldLabel="Message Operations"
                attachIcon={ImagePlus}
                attachLabel="Add photos"
                pendingSummary={pending.length ? (pending.length === 1 ? pending[0].name : `${pending.length} photos ready to send`) : null}
                pendingPhotos={pending}
                clearPendingLabel="Remove attached photos"
                onClearPending={clearPending}
                pendingNote={<WhyWeAsk>Only GRIDGO Operations can see these photos.</WhyWeAsk>}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
