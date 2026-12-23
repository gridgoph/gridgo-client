import { Minus, Plus, RotateCcw } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  PanResponder,
  Platform,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSharedValue } from "react-native-reanimated";

import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { Sheet } from "@/components/Sheet";
import { ProblemLine } from "@/components/organization/MemberParts";
import { useThemeColors } from "@/hooks/useTheme";
import {
  clampLogoTransform,
  logoBaseDisplay,
  logoCropRect,
  maxLogoZoom,
  zoomLogoTransform,
  type LogoCandidate,
  type LogoCropRect,
  type LogoCropTransform,
} from "@/lib/partnerLogo";

type Props = {
  candidate: LogoCandidate | null;
  saving: boolean;
  picking?: boolean;
  error: string;
  onCancel: () => void;
  onChooseAnother: () => void;
  onConfirm: (crop: LogoCropRect, untouched: boolean) => void;
};

const INITIAL_TRANSFORM: LogoCropTransform = { zoom: 1, offsetX: 0, offsetY: 0 };
const ZOOM_STEP = 0.25;

function touchDistance(
  touches: readonly { pageX: number; pageY: number }[],
): number {
  if (touches.length < 2) return 0;
  const dx = touches[0]!.pageX - touches[1]!.pageX;
  const dy = touches[0]!.pageY - touches[1]!.pageY;
  return Math.hypot(dx, dy);
}

function formatZoom(zoom: number): string {
  const rounded = Math.round(zoom * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(1) : rounded.toFixed(2).replace(/0$/, "")}×`;
}

/**
 * In-app square crop step for organization logos (`gridgo-client#713`).
 *
 * Works identically on Android, iOS and web with zero extra native modules:
 * - Native: 1-finger pan + 2-finger pinch via `PanResponder` (inside `Sheet`'s
 *   `Modal`, where gesture-handler detectors do not fire).
 * - Web: pointer drag + wheel zoom (where RNW's responder does not cross the
 *   `Modal` portal).
 * - Everywhere: 44 × 44 `+`, `−` and `Reset` controls for keyboard, web and
 *   screen-reader access.
 */
export function LogoCropModal({
  candidate,
  saving,
  picking = false,
  error,
  onCancel,
  onChooseAnother,
  onConfirm,
}: Props) {
  const colors = useThemeColors();
  const busy = saving || picking;
  const { width: windowWidth } = useWindowDimensions();
  const viewportSize = Math.max(220, Math.min(Math.floor(windowWidth) - 48, 300));

  const [transform, setTransform] = useState<LogoCropTransform>(INITIAL_TRANSFORM);
  const [dragging, setDragging] = useState(false);

  const imageWidth = candidate?.width ?? 512;
  const imageHeight = candidate?.height ?? 512;
  const maxZoom = maxLogoZoom(imageWidth, imageHeight);
  const base = logoBaseDisplay(imageWidth, imageHeight, viewportSize);
  const safe = clampLogoTransform(imageWidth, imageHeight, viewportSize, transform);

  const candidateUri = candidate?.asset.uri ?? null;
  const [prevUri, setPrevUri] = useState<string | null>(candidateUri);
  if (prevUri !== candidateUri) {
    setPrevUri(candidateUri);
    setTransform(INITIAL_TRANSFORM);
  }

  // Shared values rather than refs: the responder is built during render, and
  // React Compiler allows only shared-value reads/writes inside its callbacks
  // (same pattern as `components/Sheet.tsx`).
  const latest = useSharedValue({
    imageWidth,
    imageHeight,
    viewportSize,
    transform: safe,
  });
  useEffect(() => {
    latest.set({
      imageWidth,
      imageHeight,
      viewportSize,
      transform: safe,
    });
  }, [imageWidth, imageHeight, viewportSize, safe, latest]);

  const gestureState = useSharedValue<{
    mode: "none" | "pan" | "pinch";
    startTransform: LogoCropTransform;
    startPinchDist: number;
    panAnchorDx: number;
    panAnchorDy: number;
  }>({
    mode: "none",
    startTransform: INITIAL_TRANSFORM,
    startPinchDist: 0,
    panAnchorDx: 0,
    panAnchorDy: 0,
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          setDragging(true);
          const { touches } = event.nativeEvent;
          const current = latest.get().transform;
          if (touches.length >= 2) {
            gestureState.set({
              mode: "pinch",
              startTransform: current,
              startPinchDist: Math.max(1, touchDistance(touches)),
              panAnchorDx: 0,
              panAnchorDy: 0,
            });
          } else {
            gestureState.set({
              mode: "pan",
              startTransform: current,
              startPinchDist: 0,
              panAnchorDx: 0,
              panAnchorDy: 0,
            });
          }
        },
        onPanResponderMove: (event, gesture) => {
          const { touches } = event.nativeEvent;
          const { imageWidth: w, imageHeight: h, viewportSize: vp, transform: current } = latest.get();
          const state = gestureState.get();

          if (touches.length >= 2) {
            const dist = touchDistance(touches);
            if (state.mode !== "pinch") {
              gestureState.set({
                mode: "pinch",
                startTransform: current,
                startPinchDist: Math.max(1, dist),
                panAnchorDx: gesture.dx,
                panAnchorDy: gesture.dy,
              });
              return;
            }
            const nextZoom = state.startTransform.zoom * (dist / state.startPinchDist);
            setTransform(zoomLogoTransform(w, h, vp, state.startTransform, nextZoom));
            return;
          }

          if (state.mode !== "pan") {
            gestureState.set({
              mode: "pan",
              startTransform: current,
              startPinchDist: 0,
              panAnchorDx: gesture.dx,
              panAnchorDy: gesture.dy,
            });
            return;
          }

          const deltaX = gesture.dx - state.panAnchorDx;
          const deltaY = gesture.dy - state.panAnchorDy;
          setTransform(
            clampLogoTransform(w, h, vp, {
              zoom: state.startTransform.zoom,
              offsetX: state.startTransform.offsetX + deltaX,
              offsetY: state.startTransform.offsetY + deltaY,
            }),
          );
        },
        onPanResponderRelease: () => {
          gestureState.set({ ...gestureState.get(), mode: "none" });
          setDragging(false);
        },
        onPanResponderTerminate: () => {
          gestureState.set({ ...gestureState.get(), mode: "none" });
          setDragging(false);
        },
      }),
    [latest, gestureState],
  );

  // Web pointer drag + wheel zoom (RNW does not deliver PanResponder moves inside a Modal portal).
  const webDragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => { webDragCleanup.current?.(); }, []);

  const handleWebPointerDown = useCallback((event: { clientX?: number; clientY?: number; preventDefault?: () => void }) => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (typeof event.clientX !== "number" || typeof event.clientY !== "number") return;
    event.preventDefault?.();
    const startX = event.clientX;
    const startY = event.clientY;
    const startTransform = latest.get().transform;
    setDragging(true);

    const onMove = (moveEvent: PointerEvent) => {
      const { imageWidth: w, imageHeight: h, viewportSize: vp } = latest.get();
      setTransform(
        clampLogoTransform(w, h, vp, {
          zoom: startTransform.zoom,
          offsetX: startTransform.offsetX + (moveEvent.clientX - startX),
          offsetY: startTransform.offsetY + (moveEvent.clientY - startY),
        }),
      );
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      webDragCleanup.current = null;
    };
    webDragCleanup.current?.();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    webDragCleanup.current = onUp;
  }, [latest]);

  const handleWebWheel = useCallback((event: { deltaY?: number; preventDefault?: () => void }) => {
    if (Platform.OS !== "web" || typeof event.deltaY !== "number") return;
    event.preventDefault?.();
    const { imageWidth: w, imageHeight: h, viewportSize: vp, transform: current } = latest.get();
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    setTransform(zoomLogoTransform(w, h, vp, current, current.zoom * factor));
  }, [latest]);

  const stepZoom = useCallback((delta: number) => {
    const { imageWidth: w, imageHeight: h, viewportSize: vp, transform: current } = latest.get();
    setTransform(zoomLogoTransform(w, h, vp, current, current.zoom + delta));
  }, [latest]);

  const reset = useCallback(() => {
    setTransform(INITIAL_TRANSFORM);
  }, []);

  const confirm = useCallback(() => {
    if (!candidate || busy) return;
    const { imageWidth: w, imageHeight: h, viewportSize: vp, transform: current } = latest.get();
    const rect = logoCropRect(w, h, vp, current);
    const untouched =
      Math.abs(current.zoom - 1) < 0.001 &&
      Math.abs(current.offsetX) < 0.5 &&
      Math.abs(current.offsetY) < 0.5;
    onConfirm(rect, untouched);
  }, [candidate, busy, latest, onConfirm]);

  const canZoom = maxZoom > 1.001;
  const canPan =
    Math.abs(base.width * safe.zoom - viewportSize) > 1 ||
    Math.abs(base.height * safe.zoom - viewportSize) > 1;
  const isDefault =
    Math.abs(safe.zoom - 1) < 0.001 &&
    Math.abs(safe.offsetX) < 0.5 &&
    Math.abs(safe.offsetY) < 0.5;

  const displayedW = base.width * safe.zoom;
  const displayedH = base.height * safe.zoom;
  const imgLeft = (viewportSize - displayedW) / 2 + safe.offsetX;
  const imgTop = (viewportSize - displayedH) / 2 + safe.offsetY;

  const hint = canZoom
    ? "Drag to move. Pinch or use + and − to zoom."
    : canPan
      ? "Drag to position your logo inside the square."
      : "This image already fits the square.";

  const webStageHandlers =
    Platform.OS === "web"
      ? ({
          onPointerDown: handleWebPointerDown,
          onWheel: handleWebWheel,
        } as Record<string, unknown>)
      : {};

  return (
    <Sheet
      open={Boolean(candidate)}
      onClose={onCancel}
      title="Crop logo"
      maxHeightRatio={0.94}
    >
      <ScrollView
        scrollEnabled={!dragging}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 14 }}
      >
        <View className="items-center gap-3">
          <View
            testID="logo-crop-stage"
            accessible
            accessibilityLabel="Square logo crop frame"
            accessibilityHint={hint}
            className="overflow-hidden rounded-card border-2 border-accent bg-surface-variant"
            style={[
              { width: viewportSize, height: viewportSize },
              Platform.OS === "web"
                ? ({ cursor: dragging ? "grabbing" : "grab", touchAction: "none", userSelect: "none" } as never)
                : null,
            ]}
            {...(busy ? {} : Platform.OS === "web" ? webStageHandlers : panResponder.panHandlers)}
          >
            {candidate ? (
              <Image
                testID="logo-crop-image"
                source={{ uri: candidate.asset.uri }}
                resizeMode="stretch"
                style={{
                  position: "absolute",
                  left: imgLeft,
                  top: imgTop,
                  width: displayedW,
                  height: displayedH,
                }}
              />
            ) : null}

            {/* Subtle 3×3 GRIDGO composition grid + crisp corner crop brackets. */}
            <View
              pointerEvents="none"
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
            >
              <View
                style={{
                  position: "absolute",
                  left: "33.33%",
                  top: 0,
                  bottom: 0,
                  width: 1,
                  backgroundColor: colors.tourRing,
                  opacity: 0.45,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  left: "66.66%",
                  top: 0,
                  bottom: 0,
                  width: 1,
                  backgroundColor: colors.tourRing,
                  opacity: 0.45,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  top: "33.33%",
                  left: 0,
                  right: 0,
                  height: 1,
                  backgroundColor: colors.tourRing,
                  opacity: 0.45,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  top: "66.66%",
                  left: 0,
                  right: 0,
                  height: 1,
                  backgroundColor: colors.tourRing,
                  opacity: 0.45,
                }}
              />

              {/* Corner L-brackets so the square boundary reads clearly on any photo. */}
              <CornerBracket position="tl" color={colors.tourRing} />
              <CornerBracket position="tr" color={colors.tourRing} />
              <CornerBracket position="bl" color={colors.tourRing} />
              <CornerBracket position="br" color={colors.tourRing} />
            </View>
          </View>

          <Text className="text-center text-caption text-text-secondary">{hint}</Text>

          <View className="flex-row flex-wrap items-center justify-center gap-3">
            <ControlButton
              label="Zoom out"
              disabled={busy || safe.zoom <= 1.001}
              onPress={() => stepZoom(-ZOOM_STEP)}
            >
              <Minus size={18} color={colors.textPrimary} strokeWidth={2.2} aria-hidden />
            </ControlButton>

            <Text
              testID="logo-crop-zoom"
              accessibilityLiveRegion="polite"
              className="min-w-14 text-center text-body font-medium text-text-primary"
            >
              {formatZoom(safe.zoom)}
            </Text>

            <ControlButton
              label="Zoom in"
              disabled={busy || safe.zoom >= maxZoom - 0.001}
              onPress={() => stepZoom(ZOOM_STEP)}
            >
              <Plus size={18} color={colors.textPrimary} strokeWidth={2.2} aria-hidden />
            </ControlButton>

            <ControlButton
              label="Reset crop"
              disabled={busy || isDefault}
              onPress={reset}
            >
              <RotateCcw size={16} color={colors.textPrimary} strokeWidth={2.2} aria-hidden />
            </ControlButton>
          </View>
        </View>

        {error ? <ProblemLine message={error} /> : null}

        <View className="gap-2">
          <PrimaryButton
            label={saving ? "Submitting…" : "Submit for review"}
            busy={saving}
            disabled={busy}
            onPress={confirm}
          />
          <SecondaryButton
            label={picking ? "Opening photos…" : "Choose another"}
            busy={picking}
            disabled={busy}
            onPress={onChooseAnother}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

function ControlButton({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={
        disabled
          ? "gg-touch gg-disabled items-center justify-center rounded-field border border-outline bg-surface-high"
          : "gg-touch items-center justify-center rounded-field border border-outline bg-surface-high"
      }
      style={({ pressed }) => (pressed && !disabled ? { opacity: 0.7 } : undefined)}
    >
      {children}
    </Pressable>
  );
}

function CornerBracket({ position, color }: { position: "tl" | "tr" | "bl" | "br"; color: string }) {
  const top = position === "tl" || position === "tr";
  const left = position === "tl" || position === "bl";
  return (
    <View
      style={{
        position: "absolute",
        width: 18,
        height: 18,
        ...(top ? { top: 8, borderTopWidth: 3 } : { bottom: 8, borderBottomWidth: 3 }),
        ...(left ? { left: 8, borderLeftWidth: 3 } : { right: 8, borderRightWidth: 3 }),
        borderColor: color,
        opacity: 0.9,
      }}
    />
  );
}
