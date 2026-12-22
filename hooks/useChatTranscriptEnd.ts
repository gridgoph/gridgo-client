import { useCallback, useEffect, useRef } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from "react-native";

import { useReducedMotion } from "@/hooks/useReducedMotion";
import { isAtChatEnd, shouldRepinOnResize } from "@/lib/chatScroll";

/**
 * Keeps an order conversation's newest message in view while the reader is at
 * the end, and leaves them alone once they scroll up to read history
 * (`lib/chatScroll.ts`, gridgo-client#128).
 */
export function useChatTranscriptEnd() {
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  useEffect(() => { reducedRef.current = reduced; }, [reduced]);
  const listRef = useRef<ScrollView>(null);
  const followingEnd = useRef(true);
  const viewportHeight = useRef<number | null>(null);

  const trackEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    followingEnd.current = isAtChatEnd({
      offsetY: contentOffset.y,
      viewportHeight: layoutMeasurement.height,
      contentHeight: contentSize.height,
    });
    return followingEnd.current;
  }, []);

  const keepEndInView = useCallback((event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    if (shouldRepinOnResize(viewportHeight.current, next, followingEnd.current)) {
      listRef.current?.scrollToEnd({ animated: false });
    }
    viewportHeight.current = next;
  }, []);

  /** A photo that loads after the scroll grows the transcript: stay on the newest message. */
  const keepEndOnGrow = useCallback(() => {
    if (followingEnd.current) listRef.current?.scrollToEnd({ animated: false });
  }, []);

  /** After new messages land: follow them only if the reader was at the end. */
  const followNewMessages = useCallback((animated: boolean) => {
    if (!followingEnd.current) return false;
    requestAnimationFrame(() => {
      if (followingEnd.current) listRef.current?.scrollToEnd({ animated: animated && !reducedRef.current });
    });
    return true;
  }, []);

  /** After the client sends: their own message always comes into view. */
  const jumpToEnd = useCallback(() => {
    followingEnd.current = true;
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: !reducedRef.current }));
  }, []);

  return { listRef, trackEnd, keepEndInView, keepEndOnGrow, followNewMessages, jumpToEnd };
}
