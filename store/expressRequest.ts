import { create } from "zustand";

import type { ExpressPrinterSort, ExpressShop } from "@/lib/api";
import type { ExpressPlace } from "@/store/express";

/** What the client chose from when they sent an accept-first request. */
export type ExpressRequestContext = {
  place: ExpressPlace | null;
  /** The printers on the map at Send: pins behind the waiting panels, and each shop's facts. */
  cards: ExpressShop[];
  sort: ExpressPrinterSort;
};

type ExpressRequestStore = {
  /** Keyed by the request id: the first attempt's order id, shared by every reroute. */
  requests: Record<string, ExpressRequestContext>;
  remember: (requestId: string, context: ExpressRequestContext) => void;
  /** Adds what a later printers read learned (Pick a shop myself), keeping the rest. */
  addCards: (requestId: string, cards: ExpressShop[]) => void;
};

/**
 * The request's own context, in memory only. The order projection carries
 * neither the client's place nor the other printers, and the Express flow
 * resets when its route goes; after a relaunch the panels simply draw without
 * the extra pins and facts rather than guess them.
 */
export const useExpressRequest = create<ExpressRequestStore>((set, get) => ({
  requests: {},
  remember: (requestId, context) => set({ requests: { ...get().requests, [requestId]: context } }),
  addCards: (requestId, cards) => {
    const current = get().requests[requestId];
    if (!current) return;
    const byId = new Map(current.cards.map((card) => [card.supplierId, card]));
    for (const card of cards) byId.set(card.supplierId, card);
    set({ requests: { ...get().requests, [requestId]: { ...current, cards: [...byId.values()] } } });
  },
}));
