import { useRouter } from "expo-router";
import { useCallback, useState } from "react";

import { EXPRESS_RIGHTS_SCOPE } from "@/components/express/PayStep";
import * as api from "@/lib/api";
import { ASK_MAP_NOT_UPDATED, ASK_MAP_UPDATING, ASK_UNCERTAIN, askErrorLine } from "@/lib/askPrice";
import { isUncertainCheckout } from "@/lib/checkoutReconcile";
import { ARTWORK_RIGHTS_UNPUBLISHED, ARTWORK_RIGHTS_UNREAD } from "@/lib/legal";
import { apiErrorCode } from "@/lib/whoPrints";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { askPriceBody, claimMapSend, expressFlow, releaseMapSend, useExpress } from "@/store/express";
import { requestContext, useExpressRequest } from "@/store/expressRequest";

/**
 * "Ask this shop" (gridgo-api#530): the prepared files go to a shop with no
 * live rate through `POST /express/ask-price`, and the client lands on the
 * waiting screen with GRIDGO's one-minute countdown. On a price
 * discussion's own map (`discussion_map`) the pin is picked with
 * `askPrice: true` instead; no other reroute accepts that.
 *
 * GRIDGO can place the order and still lose its answer. So each send's exact
 * body and Idempotency-Key stay in the Express draft (`askSends`, by the
 * draft part of the body) until GRIDGO says yes or no for sure: sending the
 * same files to the same shop again, even after going back to Preview or
 * asking another shop in between, is the very same request, and GRIDGO
 * answers it with the order it already made.
 *
 * One map send runs at a time (`claimMapSend`, shared with the priced pick).
 * A send belongs to the Express flow that made it: an answer that lands after
 * the client left Express, or started another draft, touches nothing there.
 */
export function useAskShop() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const busy = useExpress((state) => state.asking != null);

  const open = (orderId: string, flow: number) => {
    const state = useExpress.getState();
    // The client left the map while it was sent: the order is in Orders, the screen stays where they are.
    if (expressFlow() !== flow || state.leaving || state.step !== "printer") return;
    state.leave();
    requestAnimationFrame(() => {
      if (expressFlow() === flow) router.replace({ pathname: "/express/order/[id]", params: { id: orderId } });
    });
  };

  const stale = async (flow: number) => {
    setError(ASK_MAP_UPDATING);
    await useExpress.getState().loadPrinters();
    if (expressFlow() !== flow) return;
    setError(useExpress.getState().shopsError ? ASK_MAP_NOT_UPDATED : askErrorLine("express_ask_price_unavailable"));
  };

  const failed = async (failure: unknown, flow: number, target: { orderId: string } | null) => {
    if (expressFlow() !== flow) return;
    const code = apiErrorCode(failure);
    if (code === "express_ask_price_unavailable") return stale(flow);
    setError(askErrorLine(code));
    // The request moved on (its choice ran out): show where it is now.
    if (target && code === "express_reroute_not_waiting") open(target.orderId, flow);
  };

  const ask = async (card: api.ExpressShop) => {
    const state = useExpress.getState();
    const target = state.rerouteFor;
    // Only a price discussion's own map can pick an Ask price shop (gridgo-api `src/express-accept-first.js`).
    if (target && !target.scoped) return;
    const draft = target ? null : askPriceBody(state, card);
    if (!target && !draft) {
      setError("Your files are still being prepared. Try again in a moment.");
      return;
    }
    // Claimed before anything is awaited, so a second tap finds it taken.
    const flow = claimMapSend(card.supplierId);
    if (flow == null) return;
    const mine = () => expressFlow() === flow;
    setError(null);
    if (target) {
      try {
        const result = await api.rerouteExpress(target.orderId, { action: "pick", supplierId: card.supplierId, askPrice: true });
        useExpressRequest.getState().addCards(target.requestId, [card]);
        open(result.orderId, flow);
      } catch (failure) {
        await failed(failure, flow, target);
      } finally {
        releaseMapSend(flow);
      }
      return;
    }
    // The map as it was when sent: the waiting screen draws it, whatever the store holds by then.
    const remembered = requestContext(state);
    const snapshot = { ...remembered, cards: [...remembered.cards, card] };
    const draftKey = JSON.stringify(draft);
    const forget = () => {
      if (!mine()) return;
      const { [draftKey]: _settled, ...rest } = useExpress.getState().askSends;
      useExpress.setState({ askSends: rest });
    };
    try {
      let pending = useExpress.getState().askSends[draftKey];
      if (!pending) {
        const artworkRights = await artworkRightsPayload();
        pending = { body: { ...draft!, artworkRights }, key: api.newIdempotencyKey() };
        if (mine()) useExpress.setState({ askSends: { ...useExpress.getState().askSends, [draftKey]: pending } });
      }
      let order: api.Order;
      try {
        ({ order } = await api.askExpressPrice(pending.body, pending.key));
      } catch (failure) {
        if (isUncertainCheckout(failure)) {
          // GRIDGO may have it: the retry sends the same body and key.
          if (mine()) setError(ASK_UNCERTAIN);
          return;
        }
        forget();
        await failed(failure, flow, null);
        return;
      }
      forget();
      // The order is real whichever flow is on screen now; it is drawn from the map it was sent from.
      useExpressRequest.getState().remember(order.id, snapshot);
      if (!mine()) return;
      useArtworkRights.getState().setAgreed(EXPRESS_RIGHTS_SCOPE, false);
      open(order.id, flow);
    } catch (failure) {
      if (!mine()) return;
      // The rights statement could not be read: said as it is, nothing was sent.
      const message = failure instanceof Error ? failure.message : "";
      if (message === ARTWORK_RIGHTS_UNREAD || message === ARTWORK_RIGHTS_UNPUBLISHED) setError(message);
      else setError(askErrorLine(apiErrorCode(failure)));
    } finally {
      releaseMapSend(flow);
    }
  };

  const clearError = useCallback(() => setError(null), []);
  return { ask, busy, error, clearError };
}
