import { Image, Modal, Platform, StatusBar, View } from "react-native";
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/Pressable";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { viewerTopInset } from "@/lib/gallery";

type Props = {
  visible: boolean;
  /** The picked receipt on this phone. Nothing is drawn without one. */
  uri: string | null | undefined;
  /** What the picture is, for a screen reader: "Payment receipt". */
  label: string;
  onClose: () => void;
};

/**
 * The receipt a client attached, full screen, before they send it.
 *
 * Three payment forms each carried their own copy of this with a fixed top
 * padding and no animation: it cut in, sat under the notch on a tall iPhone
 * and left a blank band on Android. One viewer now, on the photo viewer's
 * rules (`components/SamplePhotoViewer.tsx`): it fades, draws edge to edge, and
 * measures its own insets, because a `Modal` is its own window and the
 * screen's provider reads 0 at the top inside it. Android Back closes it.
 */
export function ReceiptProofViewer({ visible, uri, label, onClose }: Props) {
  const reducedMotion = useReducedMotion();
  return (
    <Modal visible={visible} transparent={false} animationType={reducedMotion ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <ReceiptStage uri={uri} label={label} onClose={onClose} />
      </SafeAreaProvider>
    </Modal>
  );
}

function ReceiptStage({ uri, label, onClose }: Omit<Props, "visible">) {
  const insets = useSafeAreaInsets();
  const top = viewerTopInset(insets.top, Platform.OS, StatusBar.currentHeight) + 16;
  return (
    <View
      testID="receipt-proof-stage"
      className="flex-1 gap-4 bg-canvas px-4"
      style={{ paddingTop: top, paddingBottom: insets.bottom + 16 }}
    >
      <SecondaryButton label="Close receipt" onPress={onClose} />
      {uri ? (
        <Pressable className="flex-1" onPress={onClose} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Closes the preview">
          <Image source={{ uri }} resizeMode="contain" style={{ flex: 1, width: "100%" }} />
        </Pressable>
      ) : null}
    </View>
  );
}
