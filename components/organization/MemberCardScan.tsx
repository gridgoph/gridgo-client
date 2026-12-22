import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";

import { QrCameraScanner } from "@/components/QrCameraScanner";
import { SecondaryButton } from "@/components/SecondaryButton";
import { scanMemberCard, type MemberCard } from "@/lib/membershipsApi";
import { getCameraNative } from "@/lib/nativeModules";
import { refusal } from "@/lib/organizationMembers";

export function MemberCardScan({ invite }: { invite?: ReactNode }) {
  const camera = getCameraNative();
  const [scanning, setScanning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<MemberCard | null>(null);
  const generation = useRef(0);
  useFocusEffect(useCallback(() => () => {
    generation.current++;
    setScanning(false);
    setChecking(false);
    setResult(null);
    setError("");
  }, []));

  if (!camera) return invite ?? null;

  const open = async () => {
    const mine = generation.current;
    setError("");
    setResult(null);
    try {
      const permission = await camera.Camera.requestCameraPermissionsAsync();
      if (mine !== generation.current) return;
      if (permission.granted) setScanning(true);
      else setError("Allow camera access in Settings to scan a member card.");
    } catch {
      if (mine === generation.current) setError("Could not open the camera. Try again.");
    }
  };

  const check = async (token: string) => {
    const mine = generation.current;
    setScanning(false);
    const invalid = "This QR is invalid or expired. Ask the member to show a fresh card.";
    if (!/^[\w-]{43}$/.test(token)) return setError(invalid);
    setChecking(true);
    try {
      const { card } = await scanMemberCard(token);
      if (mine === generation.current) setResult(card);
    } catch (failure) {
      if (mine === generation.current) {
        setError(refusal(failure) === "member_card_invalid" ? invalid : "Could not verify this card. Try scanning again.");
      }
    } finally {
      if (mine === generation.current) setChecking(false);
    }
  };

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center gap-2">
        {invite ? <View className="min-w-28 flex-1">{invite}</View> : null}
        <SecondaryButton className="min-w-32 flex-1" label={checking ? "Checking…" : invite ? "Scan card" : "Scan member card"}
          accessibilityLabel={checking ? "Checking…" : "Scan member card"} onPress={open} disabled={checking} />
      </View>
      {scanning ? <QrCameraScanner camera={camera} prompt="Point the camera at the member card"
        onClose={() => setScanning(false)} onScanned={check} /> : null}
      {error ? <Text className="text-body text-error" accessibilityRole="alert">{error}</Text> : null}
      {result ? (
        <View className="gg-card gap-1" accessibilityLiveRegion="polite">
          <Text className="text-body-lg font-bold text-text-primary">{result.name}</Text>
          <Text className="text-body text-success">{result.label} · {result.status}</Text>
          <Text className="text-caption text-text-secondary">Member ID {result.membershipId}</Text>
        </View>
      ) : null}
    </View>
  );
}
