import { Stack, useFocusEffect } from "expo-router";
import { ArrowLeft, Check, Lock, Phone, SendHorizontal, X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { ErrorState } from "@/components/ErrorState";
import { NoDealSheet, PriceDiscussionBar, PriceOfferCard, useNoDealMap } from "@/components/express/PriceDiscussion";
import { Pressable } from "@/components/Pressable";
import { Screen } from "@/components/Screen";
import { SkeletonBlock } from "@/components/Skeleton";
import { useChatTranscriptEnd } from "@/hooks/useChatTranscriptEnd";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import {
  CALL_LATER,
  CHAT_OPENS_LINE,
  COMPOSER_PLACEHOLDER,
  EXPRESS_CHAT_POLL_MS,
  EXPRESS_MESSAGE_MAX,
  NUMBER_HIDDEN,
  avatarSlot,
  bodySegments,
  clientFileIds,
  expressChatClosedFor,
  expressSendError,
  initialsOf,
  messageTime,
  noteAfterId,
  orderBar,
  privacyNote,
  senderLine,
  shopAccepted,
  systemLine,
  type ExpressChatInfo,
  type ExpressChatMessage,
} from "@/lib/expressChat";
import { acceptFirstStage } from "@/lib/acceptFirst";
import type { ExpressPlace } from "@/store/express";
import { isDiscussing, newerDiscussion, priceDiscussionOf, productOf } from "@/lib/priceDiscussion";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import { mergeMessages, unreadShopChatNoticeIds } from "@/lib/shopChat";
import { useNotifications } from "@/store/notifications";
import { usePlatformSettings } from "@/store/platformSettings";

const MAX_PAGES = 20;

/**
 * The client's own file name behind a prepared copy (UX review C-15). GRIDGO
 * names the copy it prepares "print-ready.pdf", so the upload is read once
 * for the name the client gave it. Null until read, or if the read fails.
 */
function useClientFileName(order: api.Order): string | null {
  const ids = clientFileIds(order);
  const prepared = order.expressOrder?.printSettings?.find((row) => row.sourceFileId)?.sourceFileId ?? null;
  const sourceId = ids.length === 1 ? prepared : null;
  const [name, setName] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!sourceId) return;
    let live = true;
    api
      .getFile(sourceId)
      .then((file) => {
        if (live && file.originalFilename) setName({ id: sourceId, name: file.originalFilename });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [sourceId]);
  return name && name.id === sourceId ? name.name : null;
}

function errorCode(error: unknown): string | null {
  const body = (error as { body?: { error?: unknown } } | null)?.body;
  return body && typeof body.error === "string" ? body.error : null;
}

/**
 * An Express order's chat with its shop (report 2F969819, gridgo-client#482):
 * the shop in the header, where the order stands in a bar under it, the
 * conversation with each shop reply's staff name, the shop's steps as lines,
 * hidden numbers as chips, the lock note, quick replies and the composer.
 * Only the transcript scrolls; everything else fits one phone screen.
 */
export function ExpressChat({
  order,
  knownName,
  openNow,
  onBack,
  orderFresh = true,
  orderReadFailed = false,
  onReadOrder,
  onOrderResult,
  place = null,
}: {
  order: api.Order;
  /** A read of the order since this screen came into focus confirmed it; Agree and the no-deal choices wait for it. */
  orderFresh?: boolean;
  orderReadFailed?: boolean;
  onReadOrder?: () => void;
  /** A price answer or no-deal choice came back. */
  onOrderResult?: (result: api.ExpressActionResult) => void;
  /** Where the client is, for the no-deal map. */
  place?: ExpressPlace | null;
  /** Back to wherever the chat was opened from. */
  onBack: () => void;
  /** The shop's name as the client chose it; null when this phone never saw the shop list. */
  knownName: string | null;
  openNow: boolean;
}) {
  const colors = useThemeColors();
  const now = useServerNow(1000);
  const { listRef, trackEnd, keepEndInView, keepEndOnGrow, followNewMessages, jumpToEnd } = useChatTranscriptEnd();
  const sequence = useRef(0);
  const lastId = useRef<string | null>(null);
  const seenUntil = useRef<string | null>(null);
  const [chat, setChat] = useState<ExpressChatInfo | null>(null);
  const [messages, setMessages] = useState<ExpressChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [callNote, setCallNote] = useState(false);
  const fileName = useClientFileName(order);
  const settings = usePlatformSettings((state) => state.settings);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      let after = lastId.current;
      let latest: ExpressChatInfo | null = null;
      const page: ExpressChatMessage[] = [];
      for (let count = 0; count < MAX_PAGES; count++) {
        const result = await api.getExpressShopChat(order.id, { after });
        if (current !== sequence.current) return;
        latest = result.chat;
        page.push(...result.messages);
        if (result.messages.length) after = result.messages[result.messages.length - 1].id;
        if (!result.nextAfter) break;
      }
      if (!latest) return;
      setChat(latest);
      setLoadError(null);
      setClosedFor(null);
      lastId.current = after;
      if (page.length) {
        seenUntil.current = page[page.length - 1].createdAt;
        setMessages((previous) => {
          const next = mergeMessages(previous, page);
          if (next.length !== previous.length) followNewMessages(previous.length > 0);
          return next;
        });
      }
      const { items, readIds, markManyRead } = useNotifications.getState();
      const ids = unreadShopChatNoticeIds(items, readIds, order.id, seenUntil.current);
      if (ids.length) void markManyRead(ids);
    } catch (error) {
      if (current !== sequence.current) return;
      const code = errorCode(error);
      if (code === "invalid_chat_cursor") {
        lastId.current = null;
        setMessages([]);
        return;
      }
      const closed = expressChatClosedFor(code);
      if (closed) setClosedFor(closed);
      else setLoadError("Could not load your messages. Check your connection and try again.");
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [followNewMessages, order.id]);

  useLiveRefresh(["notifications", "orders"], load, { refreshOnFocus: false });

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), EXPRESS_CHAT_POLL_MS);
      return () => {
        sequence.current++;
        clearInterval(timer);
      };
    }, [load]),
  );

  // The call note says itself once, then steps back.
  useEffect(() => {
    if (!callNote) return;
    const timer = setTimeout(() => setCallNote(false), 4000);
    return () => clearTimeout(timer);
  }, [callNote]);

  const send = async (payload: { body: string } | { quickMessage: { code: string } }, key: string) => {
    if (sending) return;
    setSending(key);
    setSendError(null);
    try {
      const posted = await api.sendExpressShopChat(order.id, payload);
      if ("body" in payload) setDraft("");
      setChat(posted.chat);
      const message = posted.message;
      if (message) {
        setMessages((current) => mergeMessages(current, [message]));
        lastId.current = message.id;
        seenUntil.current = message.createdAt;
      }
      jumpToEnd();
    } catch (error) {
      setSendError(expressSendError(errorCode(error)));
      void load();
    } finally {
      setSending(null);
    }
  };

  const shopName = knownName ?? messages.find((message) => message.senderShop)?.senderShop ?? "Print shop";
  // The price discussion (14BC3220): the furthest along of the chat's and the order's reads.
  const discussion = newerDiscussion(chat?.priceDiscussion ?? null, priceDiscussionOf(order));
  const product = productOf(order, discussion);
  const talking = isDiscussing(discussion);
  const stage = acceptFirstStage(order, now);
  const readOrder = onReadOrder ?? (() => undefined);
  const noDealMap = useNoDealMap(order, stage === "discussion_map", place);
  const discussionStatus = chat?.priceDiscussion?.status ?? null;
  // The chat heard of a new card or an end first: read the order so the answer is confirmed.
  useEffect(() => {
    if (discussionStatus) onReadOrder?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discussionStatus]);
  const accepted = shopAccepted(order);
  const open = chat?.status === "open";
  const bar = orderBar(order, now, fileName);
  const noteAfter = noteAfterId(messages);
  const note = privacyNote(accepted, chat?.callingAvailable ?? false);
  const callable = chat?.callingAvailable === true;
  const typed = draft.trim();

  return (
    <Screen edges={["top", "bottom"]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View className="flex-row items-center gap-3 border-b border-outline-subtle px-4 py-2">
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="h-11 w-11 items-center justify-center"
        >
          <ArrowLeft size={24} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        </Pressable>
        <ChatTitle name={shopName} openNow={openNow} />
        <Pressable
          onPress={() => setCallNote(true)}
          accessibilityRole="button"
          accessibilityLabel={`Call ${shopName}`}
          accessibilityHint={callable ? undefined : CALL_LATER}
          accessibilityState={{ disabled: !callable }}
          className="h-11 w-11 items-center justify-center rounded-pill bg-surface-variant"
          style={callable ? undefined : { opacity: 0.45 }}
        >
          <Phone size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        </Pressable>
      </View>
      {talking ? (
        <PriceDiscussionBar
          discussion={discussion}
          product={product}
          now={now}
          onExpire={() => {
            void load();
            readOrder();
          }}
        />
      ) : null}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="flex-1 gap-2 px-4 pb-3 pt-3">
          {talking ? null : <OrderBarCard bar={bar} />}
          {noDealMap.error ? (
            <Text className="text-caption text-error" accessibilityRole="alert">
              {noDealMap.error}
            </Text>
          ) : null}
          {callNote ? (
            <Text className="text-center text-caption text-text-secondary" accessibilityLiveRegion="polite">
              {CALL_LATER}
            </Text>
          ) : null}
          {chat?.warning ? (
            <Text className="text-caption text-warning" accessibilityRole="alert">
              {chat.warning}
            </Text>
          ) : null}

          {closedFor ? (
            <Text className="text-body text-text-secondary">{closedFor}</Text>
          ) : loadError && !chat ? (
            <ErrorState
              label="Could not load messages"
              body={loadError}
              onRetry={() => {
                setLoading(true);
                void load();
              }}
            />
          ) : (
            <ScrollView
              ref={listRef}
              testID="express-chat-transcript"
              className="flex-1"
              contentContainerClassName="grow gap-3 pb-2 pt-1"
              keyboardShouldPersistTaps="handled"
              onScroll={trackEnd}
              scrollEventThrottle={32}
              onLayout={keepEndInView}
              onContentSizeChange={keepEndOnGrow}
            >
              {!accepted && chat?.status === "open" && !discussion ? <SystemPill text={CHAT_OPENS_LINE} /> : null}
              {loading && !chat ? (
                <View className="gap-3">
                  <SkeletonBlock className="h-14 w-2/3 self-end rounded-card" />
                  <SkeletonBlock className="h-14 w-1/2 rounded-card" />
                </View>
              ) : (
                messages.map((message) => (
                  <View key={message.id} className="gap-3">
                    {message.systemEvent === "price_offer" && message.priceOffer ? (
                      <PriceOfferCard
                        order={order}
                        offer={message.priceOffer}
                        discussion={discussion}
                        shop={message.senderShop ?? shopName}
                        product={product}
                        showFee={serviceFeeVisibleToClient(settings)}
                        fresh={orderFresh}
                        readFailed={orderReadFailed}
                        onRetryRead={readOrder}
                        onResult={(result) => onOrderResult?.(result)}
                      />
                    ) : message.systemEvent ? (
                      <SystemPill text={systemLine(message, shopName)} />
                    ) : (
                      <Bubble message={message} />
                    )}
                    {message.id === noteAfter ? <LockNote text={note} /> : null}
                  </View>
                ))
              )}
              {chat && !noteAfter ? <LockNote text={note} /> : null}
            </ScrollView>
          )}

          {sendError ? (
            <Text className="text-caption text-error" accessibilityLiveRegion="polite">
              {sendError}
            </Text>
          ) : null}

          {open ? (
            <>
              {chat.quickReplies.length && !talking ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" className="grow-0">
                  {chat.quickReplies.map((reply) => (
                    <Pressable
                      key={reply.code}
                      onPress={() => void send({ quickMessage: { code: reply.code } }, reply.code)}
                      disabled={sending != null}
                      accessibilityRole="button"
                      accessibilityLabel={`Send: ${reply.text}`}
                      className="min-h-11 justify-center rounded-pill border border-outline px-4"
                      style={sending != null ? { opacity: 0.5 } : undefined}
                    >
                      <Text className="text-body text-text-primary">{reply.text}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              <View className="flex-row items-center gap-2 border-t border-outline-subtle pt-3">
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={COMPOSER_PLACEHOLDER}
                  placeholderTextColor={colors.textMuted}
                  maxLength={EXPRESS_MESSAGE_MAX}
                  multiline
                  accessibilityLabel={COMPOSER_PLACEHOLDER}
                  className="min-h-12 flex-1 rounded-pill border border-outline bg-surface-variant text-body text-text-primary"
                  style={{ paddingStart: 20, paddingEnd: 16, paddingTop: 12, paddingBottom: 12, maxHeight: 120 }}
                />
                <Pressable
                  onPress={() => void send({ body: typed }, "body")}
                  disabled={!typed || sending != null}
                  accessibilityRole="button"
                  accessibilityLabel="Send"
                  accessibilityState={{ disabled: !typed || sending != null, busy: sending === "body" }}
                  className="h-12 w-12 items-center justify-center rounded-pill bg-action-yellow"
                  style={!typed ? { opacity: 0.6 } : undefined}
                >
                  {sending === "body" ? (
                    <ActivityIndicator color={colors.actionYellowOn} />
                  ) : (
                    <SendHorizontal size={20} color={colors.actionYellowOn} strokeWidth={2.25} aria-hidden />
                  )}
                </Pressable>
              </View>
            </>
          ) : chat ? (
            <Text className="text-center text-caption text-text-secondary">
              {chat.status === "unavailable" ? CHAT_OPENS_LINE : "This chat is closed. It stays with your order."}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
      {stage === "discussion_choice" ? (
        <NoDealSheet
          order={order}
          shop={shopName}
          fresh={orderFresh}
          readFailed={orderReadFailed}
          onRetryRead={readOrder}
          onResult={(result) => onOrderResult?.(result)}
          onClose={onBack}
        />
      ) : null}
    </Screen>
  );
}

function ChatTitle({ name, openNow }: { name: string; openNow: boolean }) {
  const colors = useThemeColors();
  return (
    <View className="min-w-0 flex-1 flex-row items-center gap-3" accessible accessibilityRole="header" accessibilityLabel={name}>
      <View className="h-11 w-11 items-center justify-center rounded-card bg-surface-variant">
        <Text className="text-body-lg font-bold" style={{ color: colors.brand }}>
          {initialsOf(name)}
        </Text>
      </View>
      <View className="min-w-0 shrink">
        <Text className="text-body-lg font-bold text-text-primary" numberOfLines={1}>
          {name}
        </Text>
        {openNow ? <Text className="text-caption text-success">Open now</Text> : null}
      </View>
    </View>
  );
}

function OrderBarCard({ bar }: { bar: ReturnType<typeof orderBar> }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-3 rounded-card bg-surface-variant px-3 py-2.5" accessible accessibilityLabel={[bar.title, bar.line].filter(Boolean).join(". ")}>
      {bar.tone === "waiting" ? (
        <View className="h-9 w-9 rounded-pill" style={{ borderWidth: 3, borderColor: colors.outline, borderTopColor: colors.actionYellow, borderRightColor: colors.actionYellow }} />
      ) : bar.tone === "done" ? (
        <View className="h-9 w-9 items-center justify-center rounded-pill" style={{ backgroundColor: colors.success }}>
          <Check size={18} color={colors.surface} strokeWidth={3} aria-hidden />
        </View>
      ) : (
        <View className="h-9 w-9 items-center justify-center rounded-pill bg-surface-high">
          <X size={18} color={colors.textMuted} strokeWidth={2.5} aria-hidden />
        </View>
      )}
      <View className="min-w-0 flex-1">
        <Text className="text-body font-bold text-text-primary" numberOfLines={1}>
          {bar.title}
        </Text>
        {bar.line ? (
          <Text className="text-caption text-text-secondary" numberOfLines={1}>
            {bar.line}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function SystemPill({ text }: { text: string }) {
  return (
    <View className="self-center rounded-pill bg-surface-variant px-3 py-1">
      <Text className="text-caption text-text-secondary">{text}</Text>
    </View>
  );
}

function LockNote({ text }: { text: string }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-start gap-2 rounded-card border border-outline px-3 py-2.5" accessible accessibilityLabel={text}>
      <Lock size={14} color={colors.brand} strokeWidth={2} style={{ marginTop: 3 }} aria-hidden />
      <Text className="min-w-0 flex-1 text-caption text-text-secondary">{text}</Text>
    </View>
  );
}

function HiddenChip({ mine }: { mine: boolean }) {
  const colors = useThemeColors();
  return (
    <View
      className="self-start rounded-field px-2 py-0.5"
      style={{ backgroundColor: mine ? `${colors.actionYellowOn}29` : colors.surfaceHigh }}
      accessible
      accessibilityLabel={NUMBER_HIDDEN}
    >
      <Text className="text-caption font-bold" style={{ color: mine ? colors.actionYellowOn : colors.textSecondary }}>
        {NUMBER_HIDDEN}
      </Text>
    </View>
  );
}

function Bubble({ message }: { message: ExpressChatMessage }) {
  const colors = useThemeColors();
  const sender = senderLine(message);
  const segments = bodySegments(message.body);
  const ink = message.mine ? colors.actionYellowOn : colors.textPrimary;
  const avatars = [colors.warning, colors.info, colors.success, colors.brand];
  const bubble = (
    <View
      className={message.mine ? "max-w-[85%] self-end rounded-card px-4 py-2.5" : "max-w-[85%] rounded-card bg-surface-variant px-4 py-2.5"}
      style={message.mine ? { backgroundColor: colors.actionYellow } : undefined}
    >
      <View className="flex-row flex-wrap items-center gap-x-1 gap-y-1">
        {segments.map((segment, index) =>
          segment.kind === "hidden" ? (
            <HiddenChip key={index} mine={message.mine} />
          ) : (
            <Text key={index} className="text-body-lg" style={{ color: ink }}>
              {segment.text}
            </Text>
          ),
        )}
        {Array.from({ length: message.hiddenFiles }, (_, index) => (
          <HiddenChip key={`file-${index}`} mine={message.mine} />
        ))}
      </View>
      <Text
        className={message.mine ? "mt-1 text-right text-caption" : "mt-1 text-caption"}
        style={{ color: message.mine ? colors.actionYellowOnMuted : colors.textMuted }}
      >
        {messageTime(message.createdAt)}
      </Text>
    </View>
  );
  if (!sender) return bubble;
  return (
    <View className="gap-1">
      <Text className="ml-12 text-caption text-text-secondary">
        <Text className="font-bold text-text-primary">{sender.name}</Text>
        {sender.shop ? ` · ${sender.shop}` : ""}
      </Text>
      <View className="flex-row items-end gap-2">
        <View
          className="h-9 w-9 items-center justify-center rounded-pill"
          style={{ backgroundColor: avatars[avatarSlot(sender.name)] }}
          aria-hidden
        >
          <Text className="text-body font-bold" style={{ color: colors.actionYellowOn }}>
            {sender.name[0]?.toUpperCase()}
          </Text>
        </View>
        <View className="min-w-0 flex-1">{bubble}</View>
      </View>
    </View>
  );
}
