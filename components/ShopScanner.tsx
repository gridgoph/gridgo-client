import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { ArrowLeft } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Screen } from "@/components/Screen";
import { StatusBar } from "expo-status-bar";

import { PrimaryButton } from "@/components/PrimaryButton";
import { Sheet } from "@/components/Sheet";
import { ShopScanIcon } from "@/components/ShopScanIcon";
import { colors } from "@/constants/theme";
import { useAppActive } from "@/hooks/useAppActive";
import { useScreenFocused } from "@/hooks/useScreenFocused";
import { useThemeColors } from "@/hooks/useTheme";
import { getCameraNative, getImagePickerNative } from "@/lib/nativeModules";
import { scannedCode, shopCode } from "@/lib/shopCode";

type CameraState = "ready" | "blocked" | "ask" | "missing";
const noCode = "No shop QR found. Try again or enter the shop code.";

export function ShopScanner({ back, open, notice }: {
  back: () => void; open: (code: string, source?: "typed") => void; notice: string;
}) {
  const camera = getCameraNative();
  const [state, setState] = useState<CameraState>(camera ? "ask" : "missing");
  const [manual, setManual] = useState(false);
  const [input, setInput] = useState("");
  const [photo, setPhoto] = useState(false);
  const [error, setError] = useState(notice);
  const read = useRef(false);
  const active = useAppActive();
  const focused = useScreenFocused();
  const colorsNow = useThemeColors();
  const { height, width } = useWindowDimensions();
  const code = shopCode(input);
  const CameraView = camera?.CameraView;

  useEffect(() => {
    if (!camera || !active || !focused) return;
    let current = true;
    void camera.Camera.getCameraPermissionsAsync().then(p => {
      if (current) setState(p.granted ? "ready" : p.canAskAgain ? "ask" : "blocked");
    }).catch(() => { if (current) setState("missing"); });
    return () => { current = false; };
  }, [active, camera, focused]);

  async function allow() {
    try {
      if (state === "blocked") return await Linking.openSettings();
      const permission = await camera?.Camera.requestCameraPermissionsAsync();
      setState(permission?.granted ? "ready" : permission?.canAskAgain ? "ask" : "blocked");
    } catch {
      setState("missing");
    }
  }

  function scan(value: string) {
    if (read.current) return;
    read.current = true;
    const result = scannedCode(value);
    if (result) open(result);
    else setError(noCode);
  }

  async function choosePhoto() {
    const picker = getImagePickerNative();
    if (!picker || !camera) {
      setError("Photo scanning isn’t available here. Enter the shop code.");
      return;
    }
    read.current = true;
    setPhoto(true);
    try {
      const picked = await picker.launchImageLibraryAsync({ mediaTypes: ["images"] });
      if (picked.canceled) return;
      const results = await camera.scanFromURLAsync(picked.assets[0].uri, ["qr"]);
      const codes = new Set(results.map(row => scannedCode(row.data)).filter(Boolean));
      const found = [...codes][0];
      if (found && codes.size === 1) open(found);
      else setError(codes.size > 1 ? "Choose a photo with just one shop QR." : noCode);
    } catch {
      setError("Couldn’t read that photo. Try another or enter the shop code.");
    } finally {
      read.current = false;
      setPhoto(false);
    }
  }

  const showing = !manual && !photo && active && focused && state === "ready" && !!CameraView;
  return (
    <Screen backgroundColor={colors.dark.canvas}>
      {focused && <StatusBar style="light" />}
      <ScrollView contentContainerClassName="gap-3 px-4 pb-6 pt-2">
        <View className="flex-row items-center gap-1">
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} className="h-11 w-11 items-center justify-center">
            <ArrowLeft color={colors.light.surface} />
          </Pressable>
          <Text accessibilityRole="header" className="flex-1 text-h3 font-brand text-white">Scan a shop&apos;s QR</Text>
        </View>
        <View className="items-center justify-center overflow-hidden rounded-[20px]"
          style={{ height: Math.max(220, Math.min(440, height - 350)), backgroundColor: colors.dark.surfaceVariant }}>
          {showing && <CameraView facing="back" style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onMountError={() => setState("missing")}
            onBarcodeScanned={error ? undefined : event => scan(event.data)} />}
          <ShopScanIcon size={Math.min(190, width * 0.55)} camera empty={showing} />
        </View>
        <Text className="text-center text-body text-white" accessibilityLiveRegion="polite">
          {error || (state === "missing" ? "Camera unavailable. Enter the code on the sign." :
            state === "blocked" ? "Camera access is off. You can still choose a photo or type the code." :
            "Point at the QR on the shop’s counter")}
        </Text>
        {state !== "missing" && (!showing || error) && !photo && !manual && (
          <PrimaryButton label={state === "blocked" ? "Open settings" : state === "ready" ? "Scan again" : "Scan the QR"}
            onPress={() => { read.current = false; setError(""); if (state !== "ready") void allow(); }} />
        )}
        <View className="flex-row flex-wrap gap-2">
          <Pressable accessibilityRole="button" disabled={photo} onPress={choosePhoto}
            className="min-h-12 grow items-center justify-center rounded-field px-3" style={{ backgroundColor: colors.dark.surfaceHigh }}>
            <Text className="text-body font-bold text-white">{photo ? "Reading photo…" : "Choose a photo"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={photo} onPress={() => { read.current = true; setManual(true); }}
            className="min-h-12 grow items-center justify-center rounded-field border border-white px-3">
            <Text className="text-body font-bold text-white">Enter shop code</Text>
          </Pressable>
        </View>
      </ScrollView>
      <Sheet open={manual} onClose={() => { setManual(false); read.current = false; }} title="Enter shop code"
        subtitle="It is under the QR on the counter sign.">
        <KeyboardAwareScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
          <View className="gap-3 px-4 py-4">
            <Text className="text-body font-bold text-text-primary">Shop code</Text>
            <TextInput accessibilityLabel="Shop code" placeholder="AB-1234" placeholderTextColor={colorsNow.textMuted}
              autoCorrect={false} autoCapitalize="characters" value={input} onChangeText={setInput}
              className="gg-field px-4" returnKeyType="go" onSubmitEditing={() => { if (code) open(code, "typed"); }} />
            {!!input && !code && <Text className="text-caption text-text-secondary">Enter two letters and four digits.</Text>}
            <PrimaryButton label="Open the shop" disabled={!code} onPress={() => { if (code) open(code, "typed"); }} />
          </View>
        </KeyboardAwareScrollView>
      </Sheet>
    </Screen>
  );
}
