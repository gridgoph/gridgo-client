import { useRouter } from "expo-router";
import { useState } from "react";

import { EXPRESS_RIGHTS_SCOPE } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { ASK_MAP_NOT_UPDATED, ASK_MAP_UPDATING, ASK_UNCERTAIN, askErrorLine } from "@/lib/askPrice";
import { isUncertainCheckout } from "@/lib/checkoutReconcile";
import { ARTWORK_RIGHTS_UNPUBLISHED, ARTWORK_RIGHTS_UNREAD } from "@/lib/legal";
import { apiErrorCode } from "@/lib/whoPrints";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { askPriceBody, useExpress } from "@/store/express";
import { useExpressRequest } from "@/store/expressRequest";

/**
 * "Ask this shop" (gridgo-api#530): the prepared files go to a shop with no
 * live rate through `POST /express/ask-price`, and the client lands on the
 * waiting screen with GRIDGO's one-minute countdown. On a price
 * discussion's own map (`discussion_map`) the pin is picked with
 * `askPrice: true` instead; no other reroute accepts that.
 *
 * GRIDGO can place the order and still lose its answer. So the exact body and
 * Idempotency-Key that went out stay in the Express draft until GRIDGO says
 * yes or no for sure: asking the same shop for the same files again, even
 * after going back to Preview, sends the very same request, and GRIDGO
 * answers it with the order it already made. One send runs at a time
 * (`asking`, read synchronously from the store), and only a send whose map
 * is still on screen moves the screen.
 */
export function useAskShop() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const busy = useExpress((state) => state.asking != null);

  const open = (orderId: string) => {
    const state = useExpress.getState();
    // The client left the map while it was sent: the order is in Orders, the screen stays where they are.
    if (state.leaving || state.step !== "printer") return;
    state.leave();
    requestAnimationFrame(() => router.replace({ pathname: "/express/order/[id]", params: { id: orderId } }));
  };

  const stale = async () => {
    setError(ASK_MAP_UPDATING);
    await useExpress.getState().loadPrinters();
    setError(useExpress.getState().shopsError ? ASK_MAP_NOT_UPDATED : askErrorLine("express_ask_price_unavailable"));
  };

  const failed = async (failure: unknown, target: { orderId: string } | null) => {
    const code = apiErrorCode(failure);
    if (code === "express_ask_price_unavailable") return stale();
    setError(askErrorLine(code));
    // The request moved on (its choice ran out): show where it is now.
    if (target && code === "express_reroute_not_waiting") open(target.orderId);
  };

  const ask = async (card: api.ExpressShop) => {
    const state = useExpress.getState();
    if (state.asking) return;
    const target = state.rerouteFor;
    // Only a price discussion's own map can pick an Ask price shop (gridgo-api `src/express-accept-first.js`).
    if (target && !target.scoped) return;
    setError(null);
    if (target) {
      useExpress.setState({ asking: card.supplierId });
      try {
        const result = await api.rerouteExpress(target.orderId, { action: "pick", supplierId: card.supplierId, askPrice: true });
        useExpressRequest.getState().addCards(target.requestId, [card]);
        open(result.orderId);
      } catch (failure) {
        await failed(failure, target);
      } finally {
        useExpress.setState({ asking: null });
      }
      return;
    }
    const draft = askPriceBody(state, card);
    if (!draft) {
      setError("Your files are still being prepared. Try again in a moment.");
      return;
    }
    // Claimed before anything is awaited, so a second tap finds it taken.
    useExpress.setState({ asking: card.supplierId });
    try {
      const draftKey = JSON.stringify(draft);
      let pending = useExpress.getState().askSend;
      if (pending?.draftKey !== draftKey) {
        const artworkRights = await artworkRightsPayload();
        pending = { supplierId: card.supplierId, draftKey, body: { ...draft, artworkRights }, key: api.newIdempotencyKey() };
        useExpress.setState({ askSend: pending });
      }
      let order: api.Order;
      try {
        ({ order } = await api.askExpressPrice(pending.body, pending.key));
      } catch (failure) {
        if (isUncertainCheckout(failure)) {
          // GRIDGO may have it: the retry sends the same body and key.
          setError(ASK_UNCERTAIN);
          return;
        }
        useExpress.setState({ askSend: null });
        await failed(failure, null);
        return;
      }
      useExpress.setState({ askSend: null });
      // The waiting screen draws this map and the asked shop's facts.
      const now = useExpress.getState();
      useExpressRequest.getState().remember(order.id, { place: now.place, cards: [...(now.shops ?? []), card], sort: now.printerSort });
      useArtworkRights.getState().setAgreed(EXPRESS_RIGHTS_SCOPE, false);
      open(order.id);
    } catch (failure) {
      // The rights statement could not be read: said as it is, nothing was sent.
      const message = failure instanceof Error ? failure.message : "";
      if (message === ARTWORK_RIGHTS_UNREAD || message === ARTWORK_RIGHTS_UNPUBLISHED) setError(message);
      else setError(askErrorLine(apiErrorCode(failure)));
    } finally {
      useExpress.setState({ asking: null });
    }
  };

  return { ask, busy, error, clearError: () => setError(null) };
}
