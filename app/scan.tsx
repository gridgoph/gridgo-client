import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { ScannedShop } from "@/components/ScannedShop";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ShopScanner } from "@/components/ShopScanner";
import { resolveShopCode } from "@/lib/api";
import { shopCode, type ShopResolution } from "@/lib/shopCode";
import { apiErrorCode } from "@/lib/whoPrints";
import { refreshDesignPreview, useDesignPreview } from "@/store/designPreview";

const unknown = "Shop code not found. Check the sign and try again.";

export default function ScanScreen() {
  const { code, unknown: invalid } = useLocalSearchParams<{ code?: string; unknown?: string }>();
  const { enabled, session } = useDesignPreview();
  if (!enabled) return <Redirect href="/" />;
  return <Scan key={session + ":" + (code ?? invalid ?? "")} initial={shopCode(code)} invalid={!!(code || invalid)} />;
}

function Scan({ initial, invalid }: { initial: string | null; invalid: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState(initial);
  const [notice, setNotice] = useState(invalid && !initial ? unknown : "");
  const [result, setResult] = useState<ShopResolution | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const countScan = useRef(true);
  const pending = useRef<Promise<ShopResolution> | null>(null);
  const back = () => router.canGoBack() ? router.back() : router.replace("/(tabs)/home");

  useEffect(() => {
    if (!code) return;
    let current = true;
    // Replaying a mount effect must not count a second scan.
    const read = pending.current ??= resolveShopCode(code, countScan.current && retry === 0);
    void read.then(answer => {
      if (current) setResult(answer);
    }).catch(error => {
      if (!current) return;
      const reason = apiErrorCode(error);
      if (reason === "shop_code_not_found") {
        setNotice(unknown);
        setCode(null);
      } else if (reason === "not_found") {
        setNotice("Shop scanning isn’t available right now.");
        setCode(null);
        void refreshDesignPreview();
      } else setFailed(true);
    });
    return () => { current = false; };
  }, [code, retry]);

  function refresh() {
    pending.current = null;
    setResult(null);
    setFailed(false);
    setRetry(n => n + 1);
  }
  if (result) return <ScannedShop result={result} back={back} refresh={refresh} />;
  if (code) return (
    <View className="gg-screen flex-1 justify-center gap-4 px-4">
      {!failed && <ActivityIndicator />}
      <Text accessibilityLiveRegion="polite" className="text-center text-h3 text-text-primary">
        {failed ? "Couldn’t open the shop. Check your connection." : "Opening shop…"}
      </Text>
      {failed && <PrimaryButton label="Try again" onPress={refresh} />}
      <SecondaryButton label="Back" onPress={back} />
    </View>
  );
  return <ShopScanner back={back} notice={notice} open={(next, source) => {
    pending.current = null;
    countScan.current = source !== "typed";
    setRetry(0);
    setCode(next);
  }} />;
}
