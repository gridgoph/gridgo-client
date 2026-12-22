import { Image } from "expo-image";
import { ChevronLeft, ChevronRight, RectangleHorizontal, RectangleVertical, X } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, StatusBar, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";

import { fileViewer } from "@/constants/theme";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { viewerTopInset } from "@/lib/gallery";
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
type ViewerProps = {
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
};

/** Full-screen modals own a separate window and cannot rely on the stack's safe area. */
export function FileViewer({ open, ...props }: ViewerProps & { open: boolean }) {
  const reducedMotion = useReducedMotion();
  return (
    <Modal visible={open} animationType={reducedMotion ? "none" : "fade"} onRequestClose={props.onClose} statusBarTranslucent>
      {open ? (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <StatusBar barStyle="light-content" />
          <GestureHandlerRootView style={{ flex: 1 }}>
            <PageStage key={`${props.file.fileId}:${props.startIndex ?? 0}`} {...props} />
          </GestureHandlerRootView>
        </SafeAreaProvider>
      ) : null}
    </Modal>
  );
}

function PageStage({
  onClose,
  file,
  print,
  views,
  prepared,
  sample = false,
  startIndex = 0,
}: ViewerProps) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [index, setIndex] = useState(startIndex);
  const [scale, setScale] = useState(1);
  const top = viewerTopInset(insets.top, Platform.OS, StatusBar.currentHeight);
  const [stage, setStage] = useState({ width: window.width, height: Math.max(0, window.height - top - insets.bottom - 264) });
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const plans = print.product === "plans";
  // A prepared print draws every page from GRIDGO; one GRIDGO could not
  // prepare prints the original, of which only page one has a picture.
  const preparing = !sample && prepared?.status !== "ready" && prepared?.status !== "failed";
  const original = prepared?.status === "failed";
  const source = prepared?.status === "ready" ? pageImageSource(prepared, index) : null;
  const pageImage = useExpressPageImage(source);
  const image = useArtworkImage((original || sample) && index === 0 ? file.fileId : null, file);
  const pages = views?.length || readyPages(prepared)?.length || 1;
  const view = views?.[index] ?? null;
  const originalPage = view?.page ?? readyPages(prepared)?.[index]?.page;
  const pageLabel = print.pageRange && originalPage ? `File page ${originalPage}` : `Page ${index + 1} of ${pages}`;
  // Fit the actual available space after text scaling and safe-area padding.
  const size = PLAN_MM[print.planSize];
  const portrait = plans ? size.width / size.height : paperAspect(print.paper);
  const landscape = printsLandscape(print.orientation, fileSizeOf(file));
  const drawnAspect = source ? aspects[source.downloadUrlPath] : undefined;
  const aspect = drawnAspect ?? (landscape ? 1 / portrait : portrait);
  const pageWidth = Math.max(0, Math.min(stage.width - 32, (stage.height - 24) * aspect));
  const pageHeight = pageWidth / aspect;
  // Keep pinch and pan on the UI thread. Each modal needs its own gesture root on Android.
  const magnification = useSharedValue(1);
  const startScale = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const zoom = (amount: number) => {
    magnification.set(amount);
    panX.set(0);
    panY.set(0);
    setScale(amount);
  };
  const go = (offset: number) => {
    zoom(1);
    setIndex((current) => Math.min(pages - 1, Math.max(0, current + offset)));
  };
  const pinch = Gesture.Pinch()
    .onStart(() => {
      startScale.set(magnification.get());
    })
    .onUpdate((e) => {
      magnification.set(Math.min(MAX_ZOOM, Math.max(1, startScale.get() * e.scale)));
    })
    .onFinalize(() => {
      if (magnification.get() < 1.05) {
        magnification.set(1);
        panX.set(0);
        panY.set(0);
      }
      runOnJS(setScale)(magnification.get());
    });
  const drag = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      startX.set(panX.get());
      startY.set(panY.get());
    })
    .onUpdate((e) => {
      if (magnification.get() <= 1) return;
      const maxX = Math.max(0, (pageWidth * magnification.get() - stage.width) / 2);
      const maxY = Math.max(0, (pageHeight * magnification.get() - stage.height) / 2);
      panX.set(Math.max(-maxX, Math.min(maxX, startX.get() + e.translationX)));
      panY.set(Math.max(-maxY, Math.min(maxY, startY.get() + e.translationY)));
    })
    .onEnd((e) => {
      if (magnification.get() > 1 || Math.abs(e.translationX) <= Math.max(SWIPE_PX, Math.abs(e.translationY))) return;
      runOnJS(go)(e.translationX < 0 ? 1 : -1);
    });
  const movement = useAnimatedStyle(() => {
    const scale = magnification.get();
    const maxX = Math.max(0, (pageWidth * scale - stage.width) / 2);
    const maxY = Math.max(0, (pageHeight * scale - stage.height) / 2);
    return {
      transform: [
        { translateX: Math.max(-maxX, Math.min(maxX, panX.get())) },
        { translateY: Math.max(-maxY, Math.min(maxY, panY.get())) },
        { scale },
      ],
    };
  });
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
    <View
      testID="print-preview-stage"
      style={{ flex: 1, backgroundColor: fileViewer.canvas, paddingTop: top + 8, paddingBottom: insets.bottom + 12, paddingLeft: insets.left, paddingRight: insets.right }}
    >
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
          <Text className="text-body-lg font-bold" style={{ color: fileViewer.ink }} numberOfLines={1} ellipsizeMode="middle">
            {file.originalFilename}
          </Text>
          <Text className="text-body" style={{ color: fileViewer.inkMuted }}>
            {pageLabel}
          </Text>
        </View>
        <Pressable
          onPress={() => zoom(scale === 1 ? 2 : 1)}
          accessibilityRole="button"
          accessibilityLabel={`Zoom ${Math.round(scale * 100)} percent. ${scale === 1 ? "Zoom in" : "Reset"}`}
          className="min-h-11 justify-center rounded-pill px-3"
          style={{ backgroundColor: fileViewer.control }}
        >
          <Text className="text-body font-medium" style={{ color: fileViewer.ink }}>
            {Math.round(scale * 100)}%
          </Text>
        </Pressable>
      </View>

      <View className="mt-2 flex-row items-center gap-2 self-center px-4">
        {aspect > 1 ? (
          <RectangleHorizontal size={15} color={fileViewer.ink} strokeWidth={2} aria-hidden />
        ) : (
          <RectangleVertical size={15} color={fileViewer.ink} strokeWidth={2} aria-hidden />
        )}
        <Text className="shrink text-center text-body" style={{ color: fileViewer.ink }}>
          {chips.join(" · ")}
        </Text>
      </View>

      <GestureDetector gesture={Gesture.Simultaneous(pinch, drag)}>
        <View
          className="flex-1 items-center justify-center overflow-hidden"
          onLayout={({ nativeEvent: { layout } }) => setStage({ width: layout.width, height: layout.height })}
        >
          <Animated.View
            accessible={!waiting && !failure}
            accessibilityRole={waiting || failure ? undefined : "image"}
            accessibilityLabel={waiting || failure ? undefined : `${pageLabel}${view ? `, ${tierWord(view.tier)}` : ""}`}
            style={[{ width: pageWidth, height: pageHeight, backgroundColor: blue ? fileViewer.bluePaper : fileViewer.paper }, movement]}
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
          </Animated.View>
        </View>
      </GestureDetector>

      {pages > 1 ? (
        <View className="flex-row items-center justify-center gap-5">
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
      ) : null}
      <Text className="mt-2 px-4 text-center text-body" style={{ color: fileViewer.inkMuted }}>
        {scale > 1 ? "Drag to move · Tap the zoom level to reset" : pages > 1 ? "Pinch to zoom · Swipe to turn pages" : "Pinch to zoom"}
      </Text>
    </View>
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
