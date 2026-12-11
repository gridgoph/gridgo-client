import { create } from "zustand";
import { persist } from "zustand/middleware";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { liveGeneration } from "@/lib/live";
import { travelChoiceOf } from "@/lib/checkout";
import { groupSavedPlaces } from "@/lib/savedPlaces";
import { hydrateCartListings, withLineListing } from "@/lib/listingCache";
import { createPersistStorage } from "@/lib/persistStorage";

const STORAGE_KEY = "gridgo.client.cart.v2";

/**
 * The basket, which lives on GRIDGO.
 *
 * Only the cart's id is kept on this phone, and only so a draft survives the
 * app being killed — everything in it is the server's: the lines, their
 * prices, the drop-offs, and whether it has been checked out. That is what
 * makes "Place Order and Home" safe to promise, and it is why a client can
 * start a basket on one device and finish it on another.
 *
 * Every mutation goes through the API and stores whatever comes back, so the
 * screens never hold a basket the server would disagree with. A cart the
 * server has lost, or that has already been checked out, is dropped here
 * rather than shown as a basket that cannot be paid for.
 *
 * The id belongs to one account. `claim` is told who is signed in the moment
 * the session knows (`store/session.ts`), and lets go of a basket started under
 * somebody else; sign-out lets go of it too. A session that is merely still
 * restoring at launch is neither, so the basket survives the app being closed
 * and reopened (gridgoph/gridgo-client#150).
 */
export type CartState = {
  /** Persisted. The whole basket is re-read from GRIDGO with it. */
  cartId: string | null;
  /** Persisted. The account the basket was started under. */
  ownerId: string | null;
  cart: api.Cart | null;
  loading: boolean;
  /** True while a line is being added, changed or removed. */
  busy: boolean;
  error: string | null;
  hydrated: boolean;

  /** Read the basket this phone is holding, if any. */
  load: () => Promise<void>;
  /**
   * This account is signed in. Keeps the basket if it is theirs (or was saved
   * before baskets carried an owner — GRIDGO refuses it on the next read if it
   * is not), and lets go of it if it was started under another account.
   */
  claim: (userId: string) => void;
  setDefaultDropoff: (dropoff: api.OrderPoint) => Promise<api.Cart>;
  autofillDropoff: (isActive: () => boolean) => Promise<void>;
  /** The current draft basket, creating one the first time. */
  ensure: () => Promise<string>;
  /**
   * Get the basket ready before it is needed, and never wait on it.
   *
   * `POST /me/carts` is the first of the two calls behind "Add to my order",
   * and it is the one that has nothing to do with what the client just chose.
   * Started while they are still ticking options, it is finished long before
   * the tap, and the tap costs one round trip instead of two.
   */
  warm: () => void;
  /** Store whatever the API just returned. */
  adopt: (cart: api.Cart) => void;
  /** A full listing just read for a line's product (`withLineListing`). */
  putListing: (listing: api.CatalogItem) => void;
  run: <T>(work: (cartId: string) => Promise<T>) => Promise<T>;
  /**
   * Replace the basket with a new one holding only what `work` puts in it.
   *
   * For a job matched to travel another way than an emptied basket still
   * remembers (`needsFreshBasket` in `lib/requestFulfilment.ts`). The new basket is filled *before* the phone
   * lets go of the old one, so a refusal of the new line loses nothing. Only
   * then are the old basket's lines removed, so it is really empty rather than
   * a draft nobody can reach — best effort, since no screen can reach it now.
   */
  startOver: (work: (cartId: string) => Promise<api.Cart>) => Promise<api.Cart>;
  /**
   * Take these lines out of the basket this phone holds, and nothing else.
   *
   * For a cancel: what the client cancelled leaves the badge, Home and
   * checkout at once, from GRIDGO's own answer. Lines no longer in the basket
   * are skipped, and one GRIDGO no longer has counts as removed. Never moves to
   * a new basket the way `run` does — there is nothing to remove from one.
   */
  removeLines: (lineIds: readonly string[]) => Promise<void>;
  /** After checkout: this basket is spent. */
  clear: () => void;
  /** Sign-out: forget the basket without touching the server's. */
  reset: () => void;
};

/** The single in-flight `POST /me/carts`, shared by everyone who asks. */
let creating: Promise<string> | null = null;
/** An account that signed in before the saved basket came back from storage. */
let pendingOwner: string | null = null;
let loadSequence = 0;
let dropoffSequence = 0;
let dropoffMutation: Promise<unknown> = Promise.resolve();

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      cartId: null,
      ownerId: null,
      cart: null,
      loading: false,
      busy: false,
      error: null,
      hydrated: false,

      load: async () => {
        const sequence = ++loadSequence;
        // Read before the saved id is back and a basket is "empty" until the
        // next focus, which is a lost basket as far as the badge can tell.
        if (!get().hydrated) {
          await hydration();
          if (sequence !== loadSequence) return;
        }
        const cartId = get().cartId;
        if (!cartId) {
          set({ cart: null, loading: false });
          return;
        }
        set({ loading: true });
        try {
          const cart = await api.getCart(cartId);
          if (sequence !== loadSequence || get().cartId !== cartId) return;
          // A basket that has been paid for is history, not a basket.
          if (cart.state !== "draft") {
            set({ cartId: null, cart: null, error: null });
            return;
          }
          set({ cart: hydrateCartListings(cart, get().cart), error: null });
        } catch (error) {
          if (sequence !== loadSequence || get().cartId !== cartId) return;
          // 404 and 403 both mean this phone is holding an id that is no longer
          // a basket. Anything else is a connection problem worth saying.
          const status = error instanceof api.ApiError ? error.status : 0;
          if (status === 404 || status === 403) {
            set({ cartId: null, cart: null, error: null });
            return;
          }
          set({ error: userFacingError(error, "GRIDGO could not read your order.") });
        } finally {
          if (sequence === loadSequence) set({ loading: false });
        }
      },

      claim: (userId) => {
        if (!get().hydrated) {
          pendingOwner = userId;
          return;
        }
        pendingOwner = null;
        const { ownerId } = get();
        if (ownerId === userId) return;
        if (ownerId !== null) forget();
        set({ ownerId: userId });
      },

      setDefaultDropoff: async (dropoff) => {
        const sequence = ++dropoffSequence;
        const owner = liveGeneration();
        return writeDefaultDropoff(dropoff, () => sequence === dropoffSequence && owner === liveGeneration());
      },

      autofillDropoff: async (isActive) => {
        const cartId = get().cartId;
        const sequence = dropoffSequence;
        const owner = liveGeneration();
        const current = () => {
          const cart = get().cart;
          return isActive() && owner === liveGeneration() && sequence === dropoffSequence &&
            get().cartId === cartId && cart !== null && cart.id === cartId && cart.state === "draft" &&
            !cart.defaultDropoff && travelChoiceOf(cart) === "delivery";
        };
        if (!cartId || !current()) return;
        const addresses = await api.listAddresses();
        if (!current()) return;
        const grouped = groupSavedPlaces(addresses);
        const chosen = addresses.find((address) => address.isDefault) ?? grouped.home ?? grouped.work ?? grouped.named[0];
        if (!chosen) return;
        await writeDefaultDropoff({
          lat: chosen.point.lat,
          lng: chosen.point.lng,
          label: chosen.point.label || chosen.addressLine || chosen.label,
        }, current);
      },

      ensure: async () => {
        const held = get().cartId;
        if (held) return held;
        // Two callers arriving together — a warm-up and the tap that overtook
        // it — must not each create a basket and leave the client's first item
        // in the one that loses. The in-flight create is shared instead.
        if (!creating) {
          creating = api
            .createCart()
            .then((cart) => {
              set({ cartId: cart.id, cart: hydrateCartListings(cart, get().cart), error: null });
              return cart.id;
            })
            .finally(() => {
              creating = null;
            });
        }
        return creating;
      },

      warm: () => {
        if (get().cartId) return;
        void get()
          .ensure()
          .catch(() => {
            // Nothing is on screen yet, so there is nothing to tell the client.
            // The tap itself creates the basket and reports its own failure.
          });
      },

      adopt: (cart) => {
        loadSequence++;
        set({ cartId: cart.id, cart: hydrateCartListings(cart, get().cart), loading: false, error: null });
      },

      putListing: (listing) => {
        const cart = get().cart;
        if (cart) set({ cart: withLineListing(cart, listing) });
      },

      run: async (work) => {
        const cartId = await get().ensure();
        set({ busy: true, error: null });
        try {
          try {
            return await work(cartId);
          } catch (error) {
            // The id this phone kept is no longer this client's basket —
            // gone, checked out elsewhere, or someone else's. Nothing was
            // written to it, so the change goes into a new basket instead of
            // failing on a basket the client cannot see.
            if (!isLostCart(error) || get().cartId !== cartId) throw error;
            get().clear();
            return await work(await get().ensure());
          }
        } finally {
          set({ busy: false });
        }
      },

      startOver: async (work) => {
        const previous = get().cart;
        const owner = liveGeneration();
        set({ busy: true, error: null });
        try {
          const fresh = await api.createCart();
          const filled = await work(fresh.id);
          // Another account signed in meanwhile: this store is theirs now.
          if (owner !== liveGeneration()) return filled;
          dropoffSequence++;
          loadSequence++;
          creating = null;
          set({ cartId: filled.id, cart: hydrateCartListings(filled, null), loading: false, error: null });
          if (previous && previous.id !== filled.id) void emptyCart(previous);
          return filled;
        } finally {
          set({ busy: false });
        }
      },

      removeLines: async (lineIds) => {
        const cartId = get().cartId;
        const inBasket = (id: string) => get().cart?.lines.some((line) => line.id === id) ?? false;
        const doomed = lineIds.filter(inBasket);
        if (!cartId || !doomed.length) return;
        set({ busy: true, error: null });
        let reread = false;
        try {
          for (const lineId of doomed) {
            if (get().cartId !== cartId || !inBasket(lineId)) continue;
            try {
              get().adopt(await api.removeCartLine(cartId, lineId));
            } catch (error) {
              if (isLostCart(error)) {
                // The basket itself is gone or spent, so nothing of it is left to show.
                if (get().cartId === cartId) forget();
                return;
              }
              if (!(error instanceof api.ApiError && error.message === "cart_line_not_found")) throw error;
              // Already gone on GRIDGO: the basket is read again, prices and all.
              reread = true;
            }
          }
        } finally {
          set({ busy: false });
        }
        if (reread && get().cartId === cartId) await get().load();
      },

      clear: () => forget(),

      reset: () => {
        pendingOwner = null;
        forget();
        set({ ownerId: null, busy: false });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createPersistStorage(),
      partialize: (state) => ({ cartId: state.cartId, ownerId: state.ownerId }) as unknown as CartState,
      onRehydrateStorage: () => () => {
        useCart.setState({ hydrated: true });
        if (pendingOwner) useCart.getState().claim(pendingOwner);
      },
    },
  ),
);

/** Let go of the basket this phone holds, and of anything still in flight for it. */
function forget(): void {
  dropoffSequence++;
  loadSequence++;
  creating = null;
  useCart.setState({ cartId: null, cart: null, loading: false, error: null });
}

/** Resolves once the saved basket id has come back from storage. */
function hydration(): Promise<void> {
  if (useCart.getState().hydrated) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useCart.subscribe((state) => {
      if (!state.hydrated) return;
      unsubscribe();
      resolve();
    });
  });
}

/**
 * GRIDGO refused a change because the id this phone kept is not a basket this
 * client can use. Matched by code, not status: a missing *line* is also a 404,
 * and a held account is also a 403, and neither means the basket is gone.
 */
function isLostCart(error: unknown): boolean {
  if (!(error instanceof api.ApiError)) return false;
  return (error.status === 404 && error.message === "cart_not_found") ||
    (error.status === 403 && error.message === "forbidden") ||
    (error.status === 409 && error.message === "cart_checked_out");
}

/** True when there is anything in the basket. */
export function cartHasContent(state: Pick<CartState, "cart">): boolean {
  return (state.cart?.lines.length ?? 0) > 0;
}

/**
 * True when the phone holds a basket worth opening checkout for: read from
 * GRIDGO, still a draft, and with something in it. A remembered id alone is
 * not one — an empty or finished basket counts as no basket, so an order
 * button starts a print job instead of opening "Nothing to print yet"
 * (gridgoph/gridgo-client#250).
 */
export function cartIsOpen(state: Pick<CartState, "cartId" | "cart">): boolean {
  const { cartId, cart } = state;
  return cartId !== null && cart?.id === cartId && cart.state === "draft" && cart.lines.length > 0;
}

/** How many things are in the basket, for the badge on Home. */
export function cartLineCount(state: Pick<CartState, "cart">): number {
  return state.cart?.lines.length ?? 0;
}

/** Remove every line from a basket this phone has let go of. Failures are dropped. */
async function emptyCart(cart: api.Cart): Promise<void> {
  for (const line of cart.lines) {
    try {
      await api.removeCartLine(cart.id, line.id);
    } catch {
      // Nothing on screen reads this basket any more.
    }
  }
}

function writeDefaultDropoff(dropoff: api.OrderPoint, current: () => boolean): Promise<api.Cart> {
  const write = async () => {
    if (!current()) throw new Error("The delivery address changed. Choose it again.");
    return useCart.getState().run(async (cartId) => {
      if (!current()) throw new Error("The delivery address changed. Choose it again.");
      const cart = await api.setCartDropoffs(cartId, { defaultDropoff: dropoff });
      if (!current()) throw new Error("The delivery address changed. Choose it again.");
      useCart.getState().adopt(cart);
      return cart;
    });
  };
  const pending = dropoffMutation.then(write, write);
  dropoffMutation = pending.catch(() => undefined);
  return pending;
}
