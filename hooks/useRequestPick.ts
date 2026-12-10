import { useRouter } from "expo-router";
import { useRef, useState } from "react";

import * as api from "@/lib/api";
import { rerouteErrorLine } from "@/lib/acceptFirst";
import { requestRefusalOf } from "@/lib/expressRequestHistory";
import { apiErrorCode } from "@/lib/whoPrints";
import { useExpress } from "@/store/express";
import { useExpressRequest } from "@/store/expressRequest";

/**
 * "Pick a shop myself" on a waiting request (DCF1099B): the printer tapped on
 * the map gets the same request through `POST /orders/:id/express/reroute`,
 * at the total its card showed. Nothing new is ordered and nothing is paid.
 * The map's card sends through this while `rerouteFor` is set.
 */
export function useRequestPick() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Each send gets a number, so a history read that lands late never overwrites a newer send's line.
  const attempt = useRef(0);

  const send = async (card: api.ExpressShop) => {
    const { rerouteFor: target, shops } = useExpress.getState();
    const total = card.quote?.totalMinor ?? null;
    if (!target || total == null || card.selectable === false || busy) return;
    const mine = ++attempt.current;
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
      // Which answer that shop gave lives on whichever attempt asked it. The read goes back through the
      // request in the background: the generic line shows at once, and the real one replaces it if found.
      if (code === "express_shop_already_asked") {
        void requestRefusalOf(target.orderId, card.supplierId, api.getOrder).then((refusal) => {
          if (refusal && attempt.current === mine) setError(rerouteErrorLine(code, refusal));
        });
      }
      if (code === "express_price_changed" || code === "express_shop_unavailable") void useExpress.getState().loadPrinters();
      if (code === "express_reroute_not_waiting") {
        useExpress.getState().leave();
        requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: target.orderId } }));
      }
    } finally {
      setBusy(false);
    }
  };

  return { send, busy, error };
}
