import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { Size, Timing } from "@/lib/oneOrder";
import { createPersistStorage } from "@/lib/persistStorage";
import type { Job } from "@/lib/serviceOrder";

/**
 * Where a client is in the one order flow (gridgo-client#661), so closing or
 * reloading the app can bring them back.
 *
 * Only IDs and print choices are kept. Never file contents or names, links,
 * map pins, notes, messages or prices: those come from GRIDGO again, or are
 * asked for again (`lib/orderDraft.ts`). The record belongs to one account and
 * goes on sign-out, on leaving the flow, and once the request is sent it holds
 * the request's ID alone.
 */
export type OrderDraft = {
  category: string;
  q?: string;
  /** The product's ID, and its name to find it by when it came from a past request. */
  product: string;
  name: string;
  step: "services" | "files" | "preview" | "map";
  specs: Job["specs"];
  quantity: number;
  measurement?: Size;
  sizeCounts?: Record<string, number>;
  fileIds: string[];
  sizeOverrideFileIds?: string[];
  timing?: Timing;
  destination?: "pickup" | "delivery";
  verifiedOnly?: boolean;
  /** The request a shop turned down, so its shop is not offered again. */
  previousRequestId?: string;
  /** What was on screen but is not kept, so the client is told plainly. */
  uploading?: boolean;
  hadLinks?: boolean;
  hadNotes?: boolean;
};

/** `one` is a request of the one order flow. Without it, one of the older flow or a big order. */
export type RequestLink = { requestId: string; one?: "1" };

export type OrderPlace =
  | { draft: OrderDraft }
  /** `big` is a big order with Operations, which opens on the older request route. */
  | { request: string; big?: boolean; category?: string };

type Saved = {
  owner: string | null;
  place: OrderPlace | null;
  /** `linkMark` of the link that had started the app when this order was on screen. Android only. */
  openedBy?: number | null;
};
type OrderResumeState = Saved & {
  hydrated: boolean;
  /** The order screen that owns the record now. Null when none is open. */
  screen: object | null;
  /** A request link that opened the app before anyone was signed in. */
  link: RequestLink | null;
  /** `linkMark` of the link that started this run of the app (`store/heldLink.ts`), and whether another was tapped since. */
  opener: number | null;
  tapped: boolean;
  remember: (screen: object, owner: string, place: OrderPlace | null) => void;
  /** The order screen closed. `keep` when the session ended rather than the visit. */
  leave: (screen: object, keep?: boolean) => void;
  /** Hand a starting draft to the order screen about to open. */
  prepare: (owner: string, draft: OrderDraft) => void;
  hold: (link: RequestLink) => void;
  takeLink: () => RequestLink | null;
  reset: () => void;
};

export const useOrderResume = create<OrderResumeState>()(
  persist(
    (set, get) => ({
      owner: null,
      place: null,
      hydrated: false,
      screen: null,
      link: null,
      opener: null,
      tapped: false,
      remember: (screen, owner, place) => set({ screen, owner, place, openedBy: get().opener }),
      leave: (screen, keep = false) => {
        if (get().screen !== screen) return;
        set(keep ? { screen: null } : { screen: null, owner: null, place: null, openedBy: null });
      },
      prepare: (owner, draft) => set({ owner, place: { draft }, openedBy: get().opener }),
      hold: (link) => set({ link }),
      takeLink: () => {
        const { link } = get();
        if (link) set({ link: null });
        return link;
      },
      // `opener` stays: it is about this run of the app, not about the account.
      reset: () => set({ owner: null, place: null, screen: null, link: null, openedBy: null }),
    }),
    {
      name: "gridgo.client.orderResume.v1",
      storage: createPersistStorage<Saved>(),
      partialize: ({ owner, place, openedBy }) => ({ owner, place, openedBy }),
      // The saved copy is read after launch: an order already on screen is newer.
      merge: (saved, current) => (current.owner ? current : { ...current, ...(saved as Saved | undefined) }),
      onRehydrateStorage: () => () => {
        useOrderResume.setState({ hydrated: true });
      },
    },
  ),
);

/** This account's record, and nobody else's. */
export function placeFor(owner: string | null | undefined): OrderPlace | null {
  const saved = useOrderResume.getState();
  return owner && saved.owner === owner ? saved.place : null;
}

/** Enough to tell a link from another. The link itself may hold an invite's token, so it is never saved. */
export function linkMark(link: string): number {
  let mark = 5381;
  for (let i = 0; i < link.length; i++) mark = (Math.imul(mark, 33) ^ link.charCodeAt(i)) >>> 0;
  return mark;
}

/** Whether the link that is said to have started the app now is the one `mark` was made from, with no other tapped since. */
export function linkRepeats(mark: number | null | undefined, now: Pick<OrderResumeState, "opener" | "tapped"> = useOrderResume.getState()): boolean {
  return !now.tapped && now.opener !== null && mark === now.opener;
}

/** Whether this account's order was started after the very link that is said to have started the app now. */
export function orderIsBack(saved: OrderResumeState, owner: string | null): boolean {
  return !!owner && saved.owner === owner && !!saved.place && linkRepeats(saved.openedBy, saved);
}

export function draftFor(owner: string | null | undefined): OrderDraft | undefined {
  const place = placeFor(owner);
  return place && "draft" in place ? place.draft : undefined;
}

/** Whether this request is already the one on screen. */
export function requestIsOpen(id: string): boolean {
  const { screen, place } = useOrderResume.getState();
  return !!screen && !!place && "request" in place && place.request === id;
}

/** The request in a link (`/services?one=1&requestId=…`, or without `one`), if it is one. */
export function requestInPath(path: string): RequestLink | null {
  const query = /(?:^|\/)services\/?\?([^#]*)/.exec(path)?.[1];
  if (!query) return null;
  const params = new URLSearchParams(query);
  const id = params.get("requestId");
  if (params.get("repeat") || !id || !/^[\w-]+$/.test(id)) return null;
  return params.get("one") === "1" ? { requestId: id, one: "1" } : { requestId: id };
}
