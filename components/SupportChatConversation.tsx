import { Fragment, useCallback, useContext, useEffect, useRef, useState } from "react";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { Stack, useRouter } from "expo-router";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import {
  Alert,
  Keyboard,
  ScrollView,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { ImagePlus } from "lucide-react-native";

import { ChatAvatar } from "@/components/ChatAvatar";
import { ChatPhoto } from "@/components/ChatPhoto";
import { ConversationDetails } from "@/components/ConversationDetails";
import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { ChatTitle } from "@/components/ChatTitle";
import { OrderChatBubble } from "@/components/OrderChatBubble";
import { OrderChatComposer } from "@/components/OrderChatComposer";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { formatTimelineStamp } from "@/lib/relativeTime";
import * as api from "@/lib/api";
import { forgetUploads, uploadAll } from "@/lib/upload/batch";
import { isAtChatEnd, shouldRepinOnResize } from "@/lib/chatScroll";
import { SUPPORT_CHAT_IMAGE_PURPOSE, addChatPhotos } from "@/lib/chatImages";
import { userFacingError } from "@/lib/copy";
import { getDocumentPickerNative } from "@/lib/nativeModules";
import { openSupportChatStream } from "@/lib/supportChatStream";
import { useSupportChatStore } from "@/store/supportChat";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";


export function SupportChatConversation({
  threadId,
  orderRef,
  peerName = "Operations",
  peerRole = "GRIDGO support",
}: {
  threadId?: string;
  orderRef?: string;
  peerName?: string;
  peerRole?: string;
}) {
  const router = useRouter();
  const setUnreadCount = useSupportChatStore((s) => s.setUnreadCount);
  const listRef = useRef<ScrollView>(null);
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const followingEnd = useRef(true);
  const viewportHeight = useRef<number | null>(null);
  const [activeId, setActiveId] = useState<string | undefined>(threadId);
  const [messages, setMessages] = useState<api.SupportChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => orderRef ? `Order #${orderRef} ` : "");
  const [sending, setSending] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<{
    threadId: string;
    query: string;
    messages: api.SupportChatMessage[];
  } | null>(null);
  const [photoResult, setPhotoResult] = useState<{
    threadId: string;
    photos: api.SupportChatAttachment[];
  } | null>(null);
  const currentThreadId = threadId || activeId;
  const searchResults = searchResult?.threadId === currentThreadId && searchResult?.query === query.trim()
    ? searchResult.messages : [];
  const photos = photoResult?.threadId === currentThreadId ? photoResult?.photos ?? [] : [];
  const [pending, setPending] = useState<api.UploadAsset[]>([]);

  const adopt = useCallback((next: api.SupportChatMessage[]) => {
    setMessages(next);
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
  }, []);

  const load = useCallback(async () => {
    try {
      if (threadId) {
        const detail = await api.getSupportChatThread(threadId);
        setActiveId(detail.thread.id);
        adopt(detail.messages);
        const read = await api.markSupportChatRead(detail.thread.id);
        if (typeof read.unreadCount === "number") setUnreadCount(read.unreadCount);
        else {
          const me = await api.getSupportChatMe();
          setUnreadCount(me.unreadCount ?? me.threads?.reduce((sum, row) => sum + row.unreadCount, 0) ?? 0);
        }
        return;
      }
      const me = await api.getSupportChatMe();
      setActiveId(me.thread?.id);
      adopt(me.messages);
      if (me.thread) {
        const read = await api.markSupportChatRead(me.thread.id);
        setUnreadCount(read.unreadCount ?? me.unreadCount ?? 0);
      } else {
        setUnreadCount(me.unreadCount ?? 0);
      }
    } catch (err) {
      setError(userFacingError(err, "Could not open Operations. Check this phone’s connection and try again."));
    } finally {
      setLoading(false);
    }
  }, [adopt, setUnreadCount, threadId]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- A network read on mount: every state it sets lands after the response, not in the effect body.
    void load();
  }, [load]);

  useEffect(() => {
    const stream = openSupportChatStream({
      onEvent: (event) => {
        if (activeId && event.thread.id !== activeId) return;
        setActiveId(event.thread.id);
        setMessages((current) => {
          if (current.some((row) => row.id === event.message.id)) return current;
          return [...current, event.message];
        });
        if (event.message.mine) return;
        void api.markSupportChatRead(event.thread.id).then((result) => {
          if (typeof result.unreadCount === "number") setUnreadCount(result.unreadCount);
        }).catch(() => {});
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      },
    });
    return () => stream.close();
  }, [activeId, setUnreadCount]);

  const trackEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    followingEnd.current = isAtChatEnd({
      offsetY: contentOffset.y,
      viewportHeight: layoutMeasurement.height,
      contentHeight: contentSize.height,
    });
  }, []);

  const keepEndInView = useCallback((event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    if (shouldRepinOnResize(viewportHeight.current, next, followingEnd.current)) {
      listRef.current?.scrollToEnd({ animated: false });
    }
    viewportHeight.current = next;
  }, []);

  const pickPhoto = useCallback(async () => {
    const picker = getDocumentPickerNative();
    if (!picker) {
      setError("This build cannot pick a photo. Install a development build that includes the file picker.");
      return;
    }
    const picked = await picker.getDocumentAsync({
      type: ["image/jpeg", "image/png", "image/webp"],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (picked.canceled || !picked.assets?.length) return;
    const added = addChatPhotos(pending, picked.assets, (asset) => asset);
    if (!added.ok) {
      setError(added.error);
      return;
    }
    setError(null);
    setPending(added.pending);
  }, [pending]);

  const send = useCallback(async () => {
    const body = draft.trim();
    if ((!body && !pending.length) || sending) return;
    setSending(true);
    setError(null);
    try {
      // Two at a time; a photo already stored is not sent again on a retry.
      const fileIds = await uploadAll(pending, SUPPORT_CHAT_IMAGE_PURPOSE);
      const posted = fileIds.length
        ? await api.sendSupportChatMessage(body, activeId, { attachmentFileIds: fileIds })
        : await api.sendSupportChatMessage(body, activeId);
      forgetUploads(pending, SUPPORT_CHAT_IMAGE_PURPOSE);
      setActiveId(posted.thread.id);
      setDraft("");
      setPending([]);
      setMessages((current) => (
        current.some((row) => row.id === posted.message.id) ? current : [...current, posted.message]
      ));
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    } catch (err) {
      setError(userFacingError(err, "That did not reach Operations. Try sending it again."));
    } finally {
      setSending(false);
    }
  }, [activeId, draft, pending, sending]);

  const removeChat = useCallback(() => {
    if (!activeId) return;
    Alert.alert(
      "Are you sure you want to delete this chat?",
      "This conversation and its photos are removed for everyone in it.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void api.deleteSupportChatThread(activeId)
              .then(() => router.back())
              .catch((err) => {
                setError(userFacingError(err, "Could not delete this chat. Try again."));
              });
          },
        },
      ],
    );
  }, [activeId, router]);


  useEffect(() => {
    const id = threadId || activeId;
    if (!id) return;
    let cancelled = false;
    void api.getSupportChatThread(id, { media: true })
      .then((detail) => {
        if (!cancelled) setPhotoResult({
          threadId: id,
          photos: detail.messages.flatMap((message) => message.attachments ?? []),
        });
      })
      .catch(() => {
        if (!cancelled) setPhotoResult({ threadId: id, photos: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, threadId, messages.length]);

  useEffect(() => {
    const id = threadId || activeId;
    if (!id || !searchQuery.trim()) return;
    let cancelled = false;
    void api.getSupportChatThread(id, { q: searchQuery })
      .then((detail) => {
        if (!cancelled) setSearchResult({ threadId: id, query: searchQuery.trim(), messages: detail.messages });
      })
      .catch(() => {
        if (!cancelled) setSearchResult({ threadId: id, query: searchQuery.trim(), messages: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, searchQuery, threadId]);

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <ChatTitle
              icon="chat"
              name={peerName}
              expanded={detailsOpen}
              onDetails={activeId ? () => {
                Keyboard.dismiss();
                setDetailsOpen((open) => !open);
              } : undefined}
            />
          ),
        }}
      />
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
        style={{ flex: 1 }}
      >
        <View className="gg-page flex-1 gap-3 pb-2 pt-1">
          {detailsOpen ? (
            <ConversationDetails
              name={peerName}
              subtitle={peerRole}
              searchValue={query}
              onSearchValueChange={setQuery}
              searchResults={searchResults}
              photos={photos}
              onDelete={removeChat}
            />
          ) : (
            <>
              {error && !loading ? (
                <ErrorState
                  label="Could not load chat"
                  body={error}
                  onRetry={() => {
                    setError(null);
                    setLoading(true);
                    void load();
                  }}
                />
              ) : (
                <ScrollView
                  ref={listRef}
                  testID="support-chat-transcript"
                  className="flex-1"
                  contentContainerClassName={messages.length ? "grow justify-end gap-3 pb-2" : "grow justify-center gap-3 pb-2"}
                  keyboardShouldPersistTaps="handled"
                  onScroll={trackEnd}
                  scrollEventThrottle={32}
                  onLayout={keepEndInView}
                >
                  {!loading && messages.length === 0 ? (
                    <View className="items-center gap-2 px-6 py-4">
                      <Text className="text-center text-h3 font-bold text-text-primary">How can we help?</Text>
                      <Text className="text-center text-body text-text-secondary">
                        Send a message or share a photo. Operations will reply here.
                      </Text>
                    </View>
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
              )}

              <OrderChatComposer
                draft={draft}
                onChangeDraft={setDraft}
                onSend={() => void send()}
                onAttach={() => void pickPhoto()}
                sending={sending}
                maxLength={4000}
                placeholder="Write to Operations"
                fieldLabel="Message Operations"
                attachIcon={ImagePlus}
                attachLabel="Add photos"
                pendingSummary={pending.length ? (pending.length === 1 ? pending[0].name : `${pending.length} photos ready to send`) : null}
                pendingPhotos={pending}
                clearPendingLabel="Remove attached photos"
                onClearPending={() => {
                  forgetUploads(pending, SUPPORT_CHAT_IMAGE_PURPOSE);
                  setPending([]);
                }}
                pendingNote={<WhyWeAsk>Only GRIDGO Operations can see these photos.</WhyWeAsk>}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
