import { createElement, memo, useEffect, useMemo, useRef } from "react";
import { View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
import { buildMapHtml, parseMapMessage, type MapModel } from "@/lib/mapHtml";

export type PrinterMapFrameProps = {
  model: MapModel;
  /** Fixed height; omitted, the map fills its parent. */
  height?: number;
  /** A tap on a printer's pin. */
  onPrinter: (id: string) => void;
  /** A long press on the map itself (gridgo-client#499). */
  onLongPress?: (point: { lat: number; lng: number }) => void;
  /** A same-building group too big to fan out: these shops, to list. */
  onGroup?: (ids: string[]) => void;
};

const TITLE = "Map of the printers near you, each with your total.";

/**
 * The printer map on the web build: the same Leaflet document as the phone,
 * in a sandboxed iframe, the way `components/DeliveryMap.tsx` draws its map.
 */
export const PrinterMapFrame = memo(function PrinterMapFrame({ model, height, onPrinter, onLongPress, onGroup }: PrinterMapFrameProps) {
  const colors = useThemeColors();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);

  // A new document only when the theme flips; everything else is posted in.
  const html = useMemo(() => buildMapHtml(model), [model.theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Posted by content, not identity: avoid serializing again when model is stable.
  const message = useMemo(() => JSON.stringify(model), [model]);
  const latestMessage = useRef(message);
  latestMessage.current = message;
  useEffect(() => {
    if (ready.current) frame.current?.contentWindow?.postMessage(message, "*");
  }, [message]);

  const picked = useRef(onPrinter);
  const pressed = useRef(onLongPress);
  const listed = useRef(onGroup);
  useEffect(() => {
    picked.current = onPrinter;
    pressed.current = onLongPress;
    listed.current = onGroup;
  }, [onPrinter, onLongPress, onGroup]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const listen = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const incoming = parseMapMessage(event.data);
      if (incoming?.type === "ready") {
        ready.current = true;
        frame.current?.contentWindow?.postMessage(latestMessage.current, "*");
      } else if (incoming?.type === "printer") picked.current(incoming.id);
      else if (incoming?.type === "longpress") pressed.current?.({ lat: incoming.lat, lng: incoming.lng });
      else if (incoming?.type === "group") listed.current?.(incoming.ids);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  return (
    <View style={height == null ? { flex: 1 } : { height }}>
      {createElement("iframe", {
        ref: frame,
        srcDoc: html,
        sandbox: "allow-scripts allow-popups",
        title: TITLE,
        onLoad: () => {
          ready.current = true;
          frame.current?.contentWindow?.postMessage(latestMessage.current, "*");
        },
        style: { border: 0, width: "100%", height: "100%", display: "block", backgroundColor: colors.surfaceVariant },
      })}
    </View>
  );
});
