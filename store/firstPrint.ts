import { create } from "zustand";
import { persist } from "zustand/middleware";

import { createPersistStorage } from "@/lib/persistStorage";

type FirstPrintState = {
  /** The account that answered, so another client on this phone is asked again. */
  owner: string | null;
  category: string | null;
  choose: (owner: string | null, category: string | null) => void;
};

/** The onboarding answer. It stays on this phone and is never sent to GRIDGO. */
export const useFirstPrint = create<FirstPrintState>()(
  persist(
    (set) => ({
      owner: null,
      category: null,
      choose: (owner, category) => set({ owner, category }),
    }),
    {
      name: "gridgo.client.firstPrint.v1",
      storage: createPersistStorage(),
      partialize: ({ owner, category }) => ({ owner, category }),
    },
  ),
);
