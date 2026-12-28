import { create } from "zustand";
import { persist } from "zustand/middleware";

import { createPersistStorage } from "@/lib/persistStorage";
import { useCart } from "@/store/cart";

type BasketQrState = {
  /** The basket, and the amount its payment QR showed when it was last opened. */
  row: { cartId: string; amountMinor: number } | null;
  record: (cartId: string, amountMinor: number) => void;
  shown: (cartId: string | null) => number | null;
  forget: () => void;
};

/**
 * What checkout's QR last asked the client to pay. This is the only copy: it is
 * saved the moment a QR is opened, so the QR opened last wins after any number
 * of restarts, and a receipt chosen later is compared with what was paid.
 *
 * It lasts as long as its basket. The amount outlives a change to the basket,
 * because a transfer already made does not change with it.
 */
export const useBasketQr = create<BasketQrState>()(
  persist(
    (set, get) => ({
      row: null,
      record: (cartId, amountMinor) => set({ row: { cartId, amountMinor } }),
      shown: (cartId) => {
        const { row } = get();
        return row && row.cartId === cartId ? row.amountMinor : null;
      },
      forget: () => {
        if (get().row) set({ row: null });
      },
    }),
    {
      name: "gridgo.client.basketQr.v1",
      storage: createPersistStorage(),
      partialize: ({ row }) => ({ row }) as BasketQrState,
      // A QR opened before the phone's copy was read is the newer one.
      merge: (saved, current) => ({ ...current, row: current.row ?? (saved as Partial<BasketQrState> | undefined)?.row ?? null }),
      onRehydrateStorage: () => () => endWithBasket(),
    },
  ),
);

/** Ordered, signed out, another account or another basket: the amount goes with its basket. */
function endWithBasket(): void {
  const { hydrated, cartId } = useCart.getState();
  const row = useBasketQr.getState().row;
  if (hydrated && row && row.cartId !== cartId) useBasketQr.getState().forget();
}
useCart.subscribe(endWithBasket);
