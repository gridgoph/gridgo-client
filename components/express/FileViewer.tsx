import { Image } from "expo-image";
import { ChevronLeft, ChevronRight, RectangleHorizontal, RectangleVertical, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, PanResponder, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fileViewer } from "@/constants/theme";
import { useArtworkImage } from "@/hooks/useArtworkImage";
import { useExpressPageImage } from "@/hooks/useExpressPageImage";
import type { ExpressPreviewFile, StoredFile } from "@/lib/api";
import { artworkBox, paperAspect, paperLabel, PLAN_MM, type ExpressPrint } from "@/lib/express";
import { PHOTO_CACHE_POLICY, photoSource } from "@/lib/photoLinks";
import {
  pageImageSource,
  planInk,
  readyPages,
  planPaperColour,
  planSizeWords,
  previewLayoutLabel,
  printsLandscape,
  tierWord,
  type PageView,
} from "@/lib/expressPreview";
import { fileSizeOf } from "@/components/express/PreviewParts";

const MAX_ZOOM = 4;
const SWIPE_PX = 48;

function distance(touches: readonly { pageX: number; pageY: number }[]): number {
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

/** The words on the viewer's chips: what is chosen, the way the shop reads it. */
export function viewerChips(print: ExpressPrint, view: PageView | null): string[] {
  if (print.product === "plans") {
    const ink = planInk(print);
    return [
      planSizeWords(print.planSize),
      print.planType === "blue_paper" ? "Blue ink, blue paper" : ink === "blue" ? "Blue ink" : ink === "colour" ? "Colour" : "B&W lines",
      "One side",
      print.layout === "fit_to_paper" ? "Fit to paper" : previewLayoutLabel(print.layout),
    ];
  }
  return [
    paperLabel(print.paper),
    view ? (view.tier === "bw" ? "B&W" : tierWord(view.tier)) : print.colourMode === "all_bw" ? "B&W" : "Colour by page",
    print.sides === "one" ? "One side" : "Two sides",
    previewLayoutLabel(print.layout),
  ];
}

/** "As it prints on A4 · fit to page", "As it prints on 24 × 36 in blue paper". */
export function asItPrints(print: ExpressPrint): string {
  if (print.product === "plans") {
    return `As it prints on ${planSizeWords(print.planSize)}${print.planType === "blue_paper" ? " blue paper" : ""}`;
  }
  return `As it prints on ${paperLabel(print.paper)} · ${previewLayoutLabel(print.layout).toLowerCase()}`;
}

/**
 * The full-screen viewer (CEB14BA0 screens 4.3 and 4.4): dark in both themes,
 * page N of M, arrows, swipe, pinch to zoom, and chips with the chosen
 * settings. Every page is GRIDGO's own picture of the prepared print
 * (gridgo-api#484) — paper, colour, orientation, layout and a plan's blue
 * paper already applied — read page by page as the client reaches it, with a
 * loading state while GRIDGO draws it and a Retry if it could not.
 */
export function FileViewer({
  open,
  onClose,
  file,
  print,
  views,
  prepared,
  sample = false,
  startIndex = 0,
}: {
  open: boolean;
  onClose: () => void;
  file: StoredFile;
  print: ExpressPrint;
  /** Printed pages in order; null while GRIDGO measures them. */
  views: PageView[] | null;
  /** GRIDGO's prepared print for these exact settings (`POST /express/preview`), or null (the guide's sample). */
  prepared: ExpressPreviewFile | null;
  /** The guide's sample file: no server, so its pages are drawn stand-ins. */
  sample?: boolean;
  startIndex?: number;
}) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [index, setIndex] = useState(startIndex);
  const [scale, setScale] = useState(1);
  const [prevStart, setPrevStart] = useState({ startIndex, open });
  if (prevStart.startIndex !== startIndex || prevStart.open !== open) {
    setPrevStart({ startIndex, open });
    setIndex(startIndex);
    setScale(1);
  }
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const plans = print.product === "plans";
  // A prepared print draws every page from GRIDGO; one GRIDGO could not
  // prepare prints the original, of which only page one has a picture.
  const preparing = !sample && prepared?.status !== "ready" && prepared?.status !== "failed";
  const original = prepared?.status === "failed";
  const source = open && prepared?.status === "ready" ? pageImageSource(prepared, index) : null;
  const pageImage = useExpressPageImage(source);
  const image = useArtworkImage(open && (original || sample) && index === 0 ? file.fileId : null, file);
  const pages = views?.length || readyPages(prepared)?.length || 1;
  const view = views?.[index] ?? null;
  const pageWord = "Page";

  const go = (offset: number) => {
    setScale(1);
    setIndex((current) => Math.min(pages - 1, Math.max(0, current + offset)));
  };

  // The responder is built during render, so what its handlers read and write
  // lives in shared values (as in components/Sheet.tsx), never a ref.
  const startDistance = useSharedValue(0);
  const startScale = useSharedValue(1);
  const liveScale = useSharedValue(1);
  const pageCount = useSharedValue(1);
  useEffect(() => {
    liveScale.set(scale);
    pageCount.set(pages);
  }, [liveScale, pageCount, scale, pages]);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const touches = event.nativeEvent.touches;
          startScale.set(liveScale.get());
          startDistance.set(touches.length >= 2 ? distance(touches) : 0);
        },
        onPanResponderMove: (event) => {
          const touches = event.nativeEvent.touches;
          if (touches.length < 2) return;
          if (!startDistance.get()) {
            startDistance.set(distance(touches));
            startScale.set(liveScale.get());
            return;
          }
          const next = Math.min(MAX_ZOOM, Math.max(1, (startScale.get() * distance(touches)) / startDistance.get()));
          setScale(Math.round(next * 100) / 100);
        },
        onPanResponderRelease: (_event, state) => {
          // A swipe turns the page only when the page is not zoomed in.
          if (startDistance.get() || liveScale.get() > 1) return;
          if (state.dx <= -SWIPE_PX) setIndex((current) => Math.min(pageCount.get() - 1, current + 1));
          else if (state.dx >= SWIPE_PX) setIndex((current) => Math.max(0, current - 1));
        },
      }),
    [startDistance, startScale, liveScale, pageCount],
  );

  // The page drawn to fit: the paper's (or plan's) own proportions, turned for landscape.
  const size = PLAN_MM[print.planSize];
  const portrait = plans ? size.width / size.height : paperAspect(print.paper);
  const landscape = printsLandscape(print.orientation, fileSizeOf(file));
  const drawnAspect = source ? aspects[source.downloadUrlPath] : undefined;
  // GRIDGO's picture is the whole printed page, so its own shape wins once it loads.
  const aspect = drawnAspect ?? (landscape ? 1 / portrait : portrait);
  const room = { width: window.width - 48, height: Math.max(200, window.height - insets.top - insets.bottom - 330) };
  const pageWidth = Math.min(room.width, room.height * aspect);
  const pageHeight = pageWidth / aspect;
  const blue = planPaperColour(print) === "blue";
  // A plan is rotated and fitted to its own size, so its picture fills the paper.
  const box = plans ? { left: 0, top: 0, width: 1, height: 1 } : artworkBox(print.paper, print.layout, fileSizeOf(file), landscape);
  const pagePicture = source && pageImage.view.kind === "image" ? pageImage.view.uri : null;
  const showsPicture = !source && index === 0 && image.uri != null;
  const grey = plans ? planInk(print) === "bw" : view ? view.tier === "bw" : print.colourMode === "all_bw";
  const waiting = preparing || (source != null && pageImage.view.kind === "loading");
  const failure = source && pageImage.view.kind === "failed" ? pageImage.view.failure : null;
  const chips = viewerChips(print, view);

  return (
    <Modal visible={open} transparent={false} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: fileViewer.canvas, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
        <View className="flex-row items-center gap-3 px-4">
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close the viewer"
            className="h-12 w-12 items-center justify-center rounded-pill"
            style={{ backgroundColor: fileViewer.control }}
          >
            <X size={22} color={fileViewer.ink} strokeWidth={2.25} aria-hidden />
          </Pressable>
          <View className="min-w-0 flex-1">
            <Text className="text-body-lg font-bold" style={{ color: fileViewer.ink }} numberOfLines={1}>
              {file.originalFilename}
            </Text>
            <Text className="text-body" style={{ color: fileViewer.inkMuted }}>
              {pageWord} {index + 1} of {pages}
            </Text>
          </View>
          <Pressable
            onPress={() => setScale(1)}
            accessibilityRole="button"
            accessibilityLabel={`Zoom ${Math.round(scale * 100)} percent. Reset`}
            className="min-h-11 justify-center rounded-pill px-3"
            style={{ backgroundColor: fileViewer.control }}
          >
            <Text className="text-body font-medium" style={{ color: fileViewer.ink }}>
              {Math.round(scale * 100)}%
            </Text>
          </Pressable>
        </View>

        <View className="mt-3 flex-row items-center gap-2 self-center rounded-pill px-4 py-1.5" style={{ backgroundColor: fileViewer.control }}>
          {aspect > 1 ? (
            <RectangleHorizontal size={15} color={fileViewer.ink} strokeWidth={2} aria-hidden />
          ) : (
            <RectangleVertical size={15} color={fileViewer.ink} strokeWidth={2} aria-hidden />
          )}
          <Text className="text-body" style={{ color: fileViewer.ink }}>
            {asItPrints(print)}
          </Text>
        </View>

        <View className="flex-1 items-center justify-center overflow-hidden" {...responder.panHandlers}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`${pageWord} ${index + 1} of ${pages}${view ? `, ${tierWord(view.tier)}` : ""}`}
            style={{
              width: pageWidth,
              height: pageHeight,
              backgroundColor: blue ? fileViewer.bluePaper : fileViewer.paper,
              transform: [{ scale }],
            }}
          >
            {pagePicture && source ? (
              <Image
                // Cached under the page's own path, which names one rendered
                // output and never changes: reopening the viewer re-signs the
                // link, and a link-keyed cache downloaded every page again.
                source={photoSource(pagePicture, `page:${source.downloadUrlPath}`)}
                cachePolicy={PHOTO_CACHE_POLICY}
                contentFit="contain"
                style={{ width: "100%", height: "100%" }}
                onLoad={(event) => {
                  const { width: w, height: h } = event.source;
                  if (w > 0 && h > 0) setAspects((all) => ({ ...all, [source.downloadUrlPath]: w / h }));
                }}
                onError={pageImage.markUnrenderable}
                testID="viewer-page-image"
                accessibilityIgnoresInvertColors
              />
            ) : waiting || failure ? (
              <PageStatus
                page={source?.page ?? index + 1}
                failure={failure}
                retryBlocked={pageImage.retryBlocked}
                onRetry={pageImage.retry}
              />
            ) : (
              <View
                style={{
                  position: "absolute",
                  left: box.left * pageWidth,
                  top: box.top * pageHeight,
                  width: box.width * pageWidth,
                  height: box.height * pageHeight,
                  overflow: "hidden",
                  // Blue paper: the white of the page takes the paper's colour, the ink stays dark.
                  ...(blue ? { mixBlendMode: "multiply" as const } : {}),
                }}
              >
                {showsPicture ? (
                  <Image
                    source={{ uri: image.uri as string }}
                    contentFit="contain"
                    style={{ width: "100%", height: "100%", ...(grey ? { filter: [{ grayscale: 1 }] } : {}) }}
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <View style={{ flex: 1, padding: 16, gap: 8 }}>
                    {view && view.tier !== "bw" && !grey ? <View style={{ height: 10, width: "40%", backgroundColor: fileViewer.blueInk }} /> : null}
                    {[0.92, 0.7, 0.85, 0.6, 0.8, 0.9, 0.55, 0.75].map((share, row) => (
                      <View key={row} style={{ height: 3, width: `${share * 100}%`, backgroundColor: blue ? fileViewer.blueInk : fileViewer.inkMuted }} />
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>
        </View>

        <View className="mt-3 flex-row items-center justify-center gap-5">
          <Pressable
            onPress={() => go(-1)}
            disabled={index === 0}
            accessibilityRole="button"
            accessibilityLabel="Previous page"
            accessibilityState={{ disabled: index === 0 }}
            className="h-12 w-12 items-center justify-center rounded-pill"
            style={{ backgroundColor: fileViewer.control, opacity: index === 0 ? 0.45 : 1 }}
          >
            <ChevronLeft size={22} color={fileViewer.ink} strokeWidth={2.25} aria-hidden />
          </Pressable>
          <Text className="text-body-lg font-bold" style={{ color: fileViewer.ink }}>
            {index + 1} / {pages}
          </Text>
          <Pressable
            onPress={() => go(1)}
            disabled={index >= pages - 1}
            accessibilityRole="button"
            accessibilityLabel="Next page"
            accessibilityState={{ disabled: index >= pages - 1 }}
            className="h-12 w-12 items-center justify-center rounded-pill"
            style={{ backgroundColor: fileViewer.control, opacity: index >= pages - 1 ? 0.45 : 1 }}
          >
            <ChevronRight size={22} color={fileViewer.ink} strokeWidth={2.25} aria-hidden />
          </Pressable>
        </View>

        <View className="mt-3 flex-row flex-wrap justify-center gap-2 px-4">
          {chips.map((chip) => (
            <View key={chip} className="rounded-pill px-3 py-1.5" style={{ backgroundColor: fileViewer.control }}>
              <Text className="text-body" style={{ color: fileViewer.ink }}>
                {chip}
              </Text>
            </View>
          ))}
        </View>
        <Text className="mt-3 text-center text-body" style={{ color: fileViewer.inkMuted }}>
          {plans ? "Pinch to zoom into details · swipe for the next page" : "Pinch to zoom · swipe for the next page"}
        </Text>
      </View>
    </Modal>
  );
}

/**
 * A page GRIDGO is still drawing, or could not: drawn on the page itself, so
 * the sheet keeps its place and the arrows stay where the thumb expects them.
 */
function PageStatus({
  page,
  failure,
  retryBlocked,
  onRetry,
}: {
  page: number;
  failure: { message: string } | null;
  retryBlocked: boolean;
  onRetry: () => void;
}) {
  return (
    <View
      className="flex-1 items-center justify-center gap-3 px-5"
      accessibilityLiveRegion="polite"
      accessibilityLabel={failure ? failure.message : `Drawing page ${page} as it prints`}
    >
      {failure ? (
        <>
          <Text className="text-center text-body" style={{ color: fileViewer.paperInk }}>
            {failure.message}
          </Text>
          <Pressable
            onPress={onRetry}
            disabled={retryBlocked}
            accessibilityRole="button"
            accessibilityState={{ disabled: retryBlocked }}
            accessibilityLabel={`Retry page ${page}`}
            className="min-h-11 justify-center rounded-pill px-5"
            style={{ backgroundColor: fileViewer.canvas, opacity: retryBlocked ? 0.45 : 1 }}
          >
            <Text className="text-button" style={{ color: fileViewer.ink }}>
              Retry
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator color={fileViewer.paperInkMuted} />
          <Text className="text-center text-body" style={{ color: fileViewer.paperInkMuted }}>
            Drawing page {page} as it prints…
          </Text>
        </>
      )}
    </View>
  );
}
