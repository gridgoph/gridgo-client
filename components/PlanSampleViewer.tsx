import { X, Zap } from "lucide-react-native";
import { useState } from "react";
import { Image, Modal, Platform, StatusBar, Text, View, useWindowDimensions } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/Pressable";
import { ZoomablePhoto } from "@/components/SamplePhotoViewer";
import { fileViewer } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import { viewerTopInset } from "@/lib/gallery";

type Props = {
  open: boolean;
  /** The card's name, at the top. */
  title: string;
  /** The plan's line, after "Pinch to zoom". */
  line: string;
  uri: string;
  /** Caches the full-size sample under its stored file id in `ZoomablePhoto`. */
  fileId?: string | null;
  alt: string;
  onClose: () => void;
  /** Express "Your files" with this plan chosen. */
  onPrint: () => void;
};

/**
 * One plan sample, full screen (issue report 35BF569B, R-3): the product's
 * name and a close at the top, the sample to pinch into, the plan's line, and
 * one yellow "Print this" that opens Express on this plan.
 *
 * Dark in both themes, over the page rather than instead of it: the client is
 * looking closer at a card, not leaving it. Like the sample loupe, the Modal
 * mounts its own gesture root, or a pinch on Android is a no-op.
 */
export function PlanSampleViewer({ open, ...stage }: Props) {
  // Jest has no native Modal host and no gesture installer: the stage is
  // still a real node so its presses can be asserted.
  if (process.env.NODE_ENV === "test") return open ? <Stage {...stage} /> : null;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={stage.onClose} statusBarTranslucent>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <Stage {...stage} />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

function Stage({ title, line, uri, fileId, alt, onClose, onPrint }: Omit<Props, "open">) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const top = viewerTopInset(insets.top, Platform.OS, StatusBar.currentHeight) + 8;
  const [zoomed, setZoomed] = useState(false);
  const edge = Math.min(width, 560) - 24;
  const isTest = process.env.NODE_ENV === "test";

  return (
    <View
      testID="plan-sample-viewer"
      accessibilityViewIsModal
      className="flex-1"
      style={{ backgroundColor: fileViewer.scrim, paddingTop: top, paddingBottom: insets.bottom + 16 }}
    >
      <View className="flex-row items-center gap-3 pl-5 pr-3">
        <Text
          className="min-w-0 flex-1 text-h3 font-bold"
          style={{ color: fileViewer.ink }}
          numberOfLines={2}
          accessibilityRole="header"
        >
          {title}
        </Text>
        <Pressable
          onPress={onClose}
          testID="plan-sample-close"
          accessibilityRole="button"
          accessibilityLabel="Close the sample"
          hitSlop={8}
          className="h-11 w-11 items-center justify-center"
        >
          <X size={26} color={fileViewer.ink} strokeWidth={2} />
        </Pressable>
      </View>

      <View className="flex-1 items-center justify-center">
        <View className="overflow-hidden rounded-card" style={{ width: edge, height: edge, backgroundColor: fileViewer.paper }}>
          {isTest ? (
            <Image
              testID="plan-sample-image"
              source={{ uri }}
              accessibilityLabel={alt}
              resizeMode="contain"
              style={{ width: edge, height: edge }}
            />
          ) : (
            <ZoomablePhoto uri={uri} fileId={fileId} alt={alt} width={edge} height={edge} zoomed={zoomed} onZoomChange={setZoomed} />
          )}
        </View>
      </View>

      <View className="gap-4 px-4">
        <Text className="text-center text-body" style={{ color: fileViewer.ink }}>
          Pinch to zoom · {line}
        </Text>
        <Pressable
          onPress={onPrint}
          testID="plan-sample-print"
          accessibilityRole="button"
          accessibilityLabel={`Print this: ${title}`}
          className="gg-btn-primary flex-row gap-2"
          style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
        >
          <Zap size={18} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} />
          <Text className="text-button text-action-yellow-on">Print this</Text>
        </Pressable>
      </View>
    </View>
  );
}
