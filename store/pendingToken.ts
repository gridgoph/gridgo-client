import { create } from "zustand";
import { persist } from "zustand/middleware";

import { createPersistStorage } from "@/lib/persistStorage";

/**
 * One link token kept through sign-in and sign-up, until its screen opens it.
 *
 * The phone answers with the saved copy after the link that started the app has
 * already been held. Whatever was held or cleared meanwhile is newer, so it
 * wins: a saved "none" must not lose the link, and a saved old link must not
 * come back once this one has been opened.
 */
type PendingTokenState = {
  token: string | null;
  hold: (token: string) => void;
  clear: () => void;
};

export function createPendingToken(name: string) {
  let atRead: PendingTokenState | undefined;
  return create<PendingTokenState>()(
    persist(
      (set) => ({
        token: null,
        hold: (token) => set({ token }),
        clear: () => set({ token: null }),
      }),
      {
        name,
        storage: createPersistStorage(),
        onRehydrateStorage: (state) => {
          atRead = state;
        },
        // Every `set` makes a new state object, so the same one means nothing changed.
        merge: (saved, current) =>
          current === atRead ? { ...current, ...(saved as Partial<PendingTokenState> | undefined) } : current,
      },
    ),
  );
}
