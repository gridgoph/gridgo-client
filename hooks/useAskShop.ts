import { useRouter } from "expo-router";
import { useRef, useState } from "react";

import { EXPRESS_RIGHTS_SCOPE } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { askErrorLine } from "@/lib/askPrice";
import { ARTWORK_RIGHTS_UNPUBLISHED, ARTWORK_RIGHTS_UNREAD } from "@/lib/legal";
import { apiErrorCode } from "@/lib/whoPrints";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { askPriceBody, useExpress } from "@/store/express";
import { useExpressRequest } from "@/store/expressRequest";

/**
 * "Ask this shop" (gridgo-api#530): the prepared files go to a shop with no
 * live rate through `POST /express/ask-price`, and the client lands on the
 * waiting screen with GRIDGO's one-minute countdown. On a request already
 * looking for its next shop, the same pin is picked with `askPrice: true`.
 * A stale pin (`409 express_ask_price_unavailable`) reads the map again.
 */
export function useAskShop() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per exact send, so a retry after a dropped answer is the same send.
  const sent = useRef<{ fingerprint: string; key: string } | null>(null);

  const open = (orderId: string) => {
    useExpress.getState().leave();
    requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: orderId } }));
  };

  const failed = (failure: unknown) => {
    const code = apiErrorCode(failure);
    setError(askErrorLine(code));
    if (code === "express_ask_price_unavailable") {
      sent.current = null;
      void useExpress.getState().loadPrinters();
    }
  };

  const ask = async (card: api.ExpressShop) => {
    if (busy) return;
    const state = useExpress.getState();
    setError(null);
    const target = state.rerouteFor;
    if (target) {
      setBusy(true);
      try {
        const result = await api.rerouteExpress(target.orderId, { action: "pick", supplierId: card.supplierId, askPrice: true });
        useExpressRequest.getState().addCards(target.requestId, [card]);
        open(result.orderId);
      } catch (failure) {
        failed(failure);
      } finally {
        setBusy(false);
      }
      return;
    }
    const body = askPriceBody(state, card);
    if (!body) {
      setError("Your files are still being prepared. Try again in a moment.");
      return;
    }
    setBusy(true);
    try {
      const artworkRights = await artworkRightsPayload();
      const fingerprint = JSON.stringify(body);
      if (sent.current?.fingerprint !== fingerprint) sent.current = { fingerprint, key: api.newIdempotencyKey() };
      const { order } = await api.askExpressPrice({ ...body, artworkRights }, sent.current.key);
      sent.current = null;
      // The waiting screen draws this map and the asked shop's facts.
      useExpressRequest.getState().remember(order.id, {
        place: state.place,
        cards: [...(state.shops ?? []), card],
        sort: state.printerSort,
      });
      open(order.id);
      useArtworkRights.getState().setAgreed(EXPRESS_RIGHTS_SCOPE, false);
    } catch (failure) {
      // The rights statement could not be read: said as it is, nothing was sent.
      const message = failure instanceof Error ? failure.message : "";
      if (message === ARTWORK_RIGHTS_UNREAD || message === ARTWORK_RIGHTS_UNPUBLISHED) setError(message);
      else failed(failure);
    } finally {
      setBusy(false);
    }
  };

  return { ask, busy, error, clearError: () => setError(null) };
}
