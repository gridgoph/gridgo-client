import { useCallback, useEffect, useRef, useState } from "react";

import { useAppActive } from "@/hooks/useAppActive";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { mergeMessages } from "@/lib/shopChat";
import { supportChatHistory } from "@/lib/supportChatHistory";
import { openSupportChatStream } from "@/lib/supportChatStream";
import { useSupportChatStore } from "@/store/supportChat";

/** Bound to one conversation. A late page must not replace replies that arrived over the stream. */
export function useSupportConversation(threadId: string | undefined, onReply: () => void, focused: boolean) {
  const foreground = useAppActive();
  const setUnreadCount = useSupportChatStore((s) => s.setUnreadCount);
  const selectedId = useRef(threadId);
  const revision = useRef(0);
  const [activeId, setActiveId] = useState(threadId);
  const [messages, setMessages] = useState<api.SupportChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const syncRead = useCallback(async (id: string, ticket: number) => {
    try {
      const read = await api.markSupportChatRead(id);
      if (ticket !== revision.current) return;
      if (typeof read.unreadCount === "number") {
        setUnreadCount(read.unreadCount);
        return;
      }
      const me = await api.getSupportChatMe();
      if (ticket === revision.current) {
        setUnreadCount(me.unreadCount ?? me.threads?.reduce((sum, row) => sum + row.unreadCount, 0) ?? 0);
      }
    } catch {
      // A badge refresh must never hide a conversation we already received.
    }
  }, [setUnreadCount]);

  const load = useCallback(async () => {
    const ticket = ++revision.current;
    const stillOpen = () => ticket === revision.current;
    try {
      const result = selectedId.current ? await api.getSupportChatThread(selectedId.current) : await api.getSupportChatMe();
      if (!stillOpen()) return;
      const id = result.thread?.id;
      selectedId.current = id;
      const history = id ? await supportChatHistory(id, result.messages, stillOpen) : result.messages;
      if (!stillOpen()) return;
      setActiveId(id);
      setMessages((existing) => mergeMessages(history, existing));
      setError(null);
      if (id) void syncRead(id, ticket);
      else setUnreadCount(0);
    } catch (err) {
      if (!stillOpen()) return;
      setError(userFacingError(err, "Couldn’t open this chat. Try again."));
    } finally {
      if (stillOpen()) setLoading(false);
    }
  }, [setUnreadCount, syncRead]);

  const append = useCallback((message: api.SupportChatMessage) => {
    selectedId.current = message.threadId;
    setActiveId(message.threadId);
    setMessages((existing) => mergeMessages(existing, [message]));
  }, []);

  useEffect(() => {
    if (!foreground || !focused) return;
    const requests = revision;
    void load();
    let reconnecting = false;
    const stream = openSupportChatStream({
      onStatus: (live) => {
        if (live && reconnecting) void load();
        reconnecting = !live;
      },
      onEvent: (event) => {
        if (event.thread.id !== selectedId.current || event.message.threadId !== selectedId.current) return;
        append(event.message);
        if (event.message.mine) return;
        onReply();
        void syncRead(event.thread.id, revision.current);
      },
    });
    return () => {
      // Invalidate the latest request, including a manual retry or reconnect.
      requests.current++;
      stream.close();
    };
  }, [append, focused, foreground, load, onReply, syncRead]);

  function retry() {
    setError(null);
    setLoading(true);
    void load();
  }

  return { activeId, messages, loading, error, retry, append };
}
