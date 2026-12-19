import { Redirect, Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Screen } from "@/components/Screen";
import { PLAIN_HEADER } from "@/components/oneOrder/header";
import { Action, ErrorLine } from "./Common";
import { openRequests, readDeal } from "@/lib/serviceOrderApi";
import { requestPath } from "@/lib/serviceRequests";
import { apiErrorCode } from "@/lib/whoPrints";

export function PausedRequest() {
  return <RequestEnd title="This request is paused." detail="Nothing was charged." />;
}

export function RequestEnd({ title, detail }: { title: string; detail?: string }) {
  const router = useRouter();
  return (
    <Screen>
      <Stack.Screen options={{ title: "Request", ...PLAIN_HEADER }} />
      <View className="gg-page gap-4 pt-6">
        <Text className="text-h2 text-text-primary">{title}</Text>
        {detail && <Text className="text-body text-text-secondary">{detail}</Text>}
        <Action title="Go home" onPress={() => router.dismissTo("/(tabs)/home")} />
      </View>
    </Screen>
  );
}

// Alerts contain only a request ID. Get the category from this client's open
// requests so approval uses the right policy, even after a cold start.
export function RequestEntry({ id }: { id: string }) {
  const [href, setHref] = useState<React.ComponentProps<typeof Redirect>["href"]>();
  const [ended, setEnded] = useState("");
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    async function resolve() {
      const row = (await openRequests()).find((request) => request.id === id);
      if (!active) return;
      if (row) return setHref(requestPath(row));
      // Checked-out and closed requests have already left the open list.
      const { deal, request } = await readDeal(id, true);
      if (!active) return;
      if (deal.id !== id) return setEnded("Request unavailable.");
      if (deal.orderId) {
        setHref({ pathname: request?.job.service.express ? "/express/order/[id]" : "/order/[id]", params: { id: deal.orderId } });
      } else {
        setEnded(deal.status === "expired" ? "This request has expired." :
          deal.status === "declined" ? "This request was declined." : "Request unavailable.");
      }
    }
    void resolve().catch((error) => {
      if (!active) return;
      if (apiErrorCode(error) === "not_found") setPaused(true);
      else if (apiErrorCode(error) === "request_not_found") setEnded("Request unavailable.");
      else setFailed(true);
    });
    return () => { active = false; };
  }, [id, retry]);
  if (href) return <Redirect href={href} />;
  if (paused) return <PausedRequest />;
  if (ended) return <RequestEnd title={ended} />;
  return (
    <Screen>
      <View className="gg-page gap-4 pt-6">
        {failed ? (
          <ErrorLine text="Couldn’t open this request." retry={() => { setFailed(false); setRetry(retry + 1); }} />
        ) : <ActivityIndicator />}
      </View>
    </Screen>
  );
}
