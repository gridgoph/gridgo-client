import { create } from "zustand";

export const useSupportChatStore = create<{
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  /** Text the next conversation opens with, for the client to read, change and send. */
  opener: string | null;
  setOpener: (opener: string | null) => void;
}>((set) => ({
  unreadCount: 0,
  setUnreadCount: (unreadCount) => set({ unreadCount }),
  opener: null,
  setOpener: (opener) => set({ opener }),
}));
