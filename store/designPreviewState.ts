import { create } from "zustand";

export type Access = { enabled: boolean; inStore?: boolean; required: number | null };
export const ordinary: Access = { enabled: false, required: null };

// Separate from /me profile edits, which do not carry the authenticated projection.
export const useDesignPreview = create<Access & {
  quotes: boolean;
  paperBooking: boolean;
  owner: string | null;
  session: number;
  checking: boolean;
  failed: boolean;
  retainProduct: boolean;
}>(() => ({ ...ordinary, quotes: false, paperBooking: false, owner: null, session: 0, checking: false, failed: false, retainProduct: false }));
