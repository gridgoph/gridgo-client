import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createPersistStorage } from "@/lib/persistStorage";

const KEPT = 50;

// The order projection omits its original request. Keep only that association,
// never a quote, address, approval, switch, pickup credential or artwork URL.
// Newest last, `KEPT` at most, and none after a sign-out.
type Links = { requests: Record<string, string>; add: (order: string, request: string) => void; reset: () => void };

export const useOrderLinks = create<Links>()(persist(set => ({
  requests: {},
  add: (order, request) => set(({ requests }) => {
    const { [order]: _, ...others } = requests;
    return { requests: Object.fromEntries([...Object.entries(others), [order, request]].slice(-KEPT)) };
  }),
  reset: () => set({ requests: {} }),
}), {
  name: "gridgo.client.oneOrders.v1", storage: createPersistStorage<Pick<Links, "requests">>(),
  partialize: ({ requests }) => ({ requests }),
}));
