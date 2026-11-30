import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import * as api from "@/lib/api";
import { rerouteErrorLine, shortPesos } from "@/lib/acceptFirst";
import { printerName } from "@/lib/homePrinter";
import { apiErrorCode } from "@/lib/whoPrints";
import { useExpress } from "@/store/express";
import { useExpressRequest } from "@/store/expressRequest";

/**
 * "Pick a shop myself" on a waiting request (DCF1099B): the map's chosen
 * printer gets the same request through `POST /orders/:id/express/reroute`,
 * at the total its card showed. Nothing new is ordered and nothing is paid.
 */
export function RequestPickFooter() {
  const router = useRouter();
  const target = useExpress((state) => state.rerouteFor);
  const supplierId = useExpress((state) => state.supplierId);
  const chosen = useExpress((state) => state.chosenShop);
  const shops = useExpress((state) => state.shops);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = chosen?.supplierId === supplierId ? chosen : (shops?.find((row) => row.supplierId === supplierId) ?? null);
  const total = card?.quote?.totalMinor ?? null;
  const ready = Boolean(target && card && total != null && card.selectable !== false);

  const send = async () => {
    if (!target || !card || total == null || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.rerouteExpress(target.orderId, { action: "pick", supplierId: card.supplierId, expectedTotalMinor: total });
      useExpressRequest.getState().addCards(target.requestId, shops ?? []);
      useExpress.getState().leave();
      requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: result.orderId } }));
    } catch (failure) {
      const code = apiErrorCode(failure);
      setError(rerouteErrorLine(code));
      if (code === "express_price_changed" || code === "express_shop_unavailable") void useExpress.getState().loadPrinters();
      if (code === "express_reroute_not_waiting") {
        useExpress.getState().leave();
        requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: target.orderId } }));
      }
    } finally {
      setBusy(false);
    }
  };

  const name = printerName(card);
  return (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        <Text className="text-caption text-text-secondary">
          {card ? "No payment yet. The shop has 1 minute to accept, then you pay." : "Pick a printer on the map."}
        </Text>
      )}
      <Pressable
        onPress={() => void send()}
        disabled={!ready || busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready || busy }}
        className={!ready || busy ? "gg-btn-primary gg-disabled" : "gg-btn-primary"}
      >
        <Text className="text-button text-action-yellow-on">
          {busy ? "Sending…" : name && total != null ? `Send to ${name} · ${shortPesos(total)}` : "Send order"}
        </Text>
      </Pressable>
    </View>
  );
}
