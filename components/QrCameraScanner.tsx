import { X } from "lucide-react-native";
import { useRef } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import type { getCameraNative } from "@/lib/nativeModules";

type CameraNative = NonNullable<ReturnType<typeof getCameraNative>>;

export type QrCameraScannerProps = {
  camera: CameraNative;
  prompt?: string;
  onScanned: (data: string) => void;
  onClose: () => void;
};

/**
 * The camera, full screen, reading one QR. The package is passed in rather
 * than imported so a build without the native module never loads it.
 */
export function QrCameraScanner({ camera, onScanned, onClose, prompt }: QrCameraScannerProps) {
  const { CameraView } = camera;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  // The scanner reports the same code many times a second; the first one counts.
  const read = useRef(false);

  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 bg-canvas">
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (read.current) return;
            read.current = true;
            onScanned(data);
          }}
        />
        <View
          className="flex-1 items-center justify-between px-4"
          style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}
        >
          <View className="w-full flex-row justify-end">
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close the camera"
              className="h-11 w-11 items-center justify-center rounded-pill bg-surface"
            >
              <X size={22} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            </Pressable>
          </View>
          <View
            aria-hidden
            className="aspect-square w-3/4 rounded-card"
            style={{ borderWidth: 3, borderColor: colors.surface }}
          />
          <View className="rounded-pill bg-surface px-4 py-2">
            <Text className="text-center text-body font-medium text-text-primary" accessibilityRole="header">
              {prompt ?? "Point the camera at your org’s QR"}
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}
