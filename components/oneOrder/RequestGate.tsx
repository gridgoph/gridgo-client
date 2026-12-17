import { Stack } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { ErrorLine } from "@/components/orderFlow/Common";
import { PausedRequest } from "@/components/orderFlow/RequestEntry";
import { Screen } from "@/components/Screen";
import { oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * Opens a request once GRIDGO says the one order flow is on. The switch kept
 * on the phone is never trusted, so a launch reads it again before deciding
 * that a request is paused.
 */
export function OneRequestGate({ children }: { children: ReactNode }) {
  const on = usePlatformSettings(s => oneOrderOn(s.settings));
  const [read, answer] = useState<"waiting" | "answered" | "failed">(on ? "answered" : "waiting");
  useEffect(() => {
    if (read !== "waiting") return;
    let current = true;
    usePlatformSettings.getState().load({ refresh: true })
      .then(() => { if (current) answer("answered"); }, () => { if (current) answer("failed"); });
    return () => { current = false; };
  }, [read]);
  if (on) return children;
  if (read === "answered") return <PausedRequest />;
  return <Screen>
    <Stack.Screen options={{ title: "Order request" }} />
    <View className="gg-page gap-4 pt-6">
      {read === "failed" ?
        <ErrorLine text="Couldn’t open this request." retry={() => answer("waiting")} /> :
        <ActivityIndicator accessibilityLabel="Checking request" />}
    </View>
  </Screen>;
}
