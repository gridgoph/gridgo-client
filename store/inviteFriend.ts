import { create } from "zustand";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { installationId } from "@/lib/installationId";
import { inviteFriendView, type InviteFriendView } from "@/lib/inviteFriend";
import { useSession } from "@/store/session";

/**
 * What the Invite a friend screen shows.
 *
 * - `unknown`: not asked yet this visit.
 * - `off`: GRIDGO answered `enabled: false`, `409 invite_friend_off` or 404
 *   (an older GRIDGO). The screen is the Founding User invite, as before.
 * - `on`: the programme runs; `view` is its answer.
 * - `error`: the read failed for another reason. A view held from before stays
 *   as last known and its link is not handed out.
 */
export type InviteFriendMode = "unknown" | "off" | "on" | "error";

type InviteFriendState = {
  mode: InviteFriendMode;
  loading: boolean;
  view: InviteFriendView | null;
  /** The account `view` belongs to. */
  ownerId: string | null;
  error: string | null;
  load: () => Promise<InviteFriendMode>;
  reset: () => void;
};

let sequence = 0;

function isOff(error: unknown): boolean {
  if (!(error instanceof api.ApiError)) return false;
  if (error.status === 404 || error.status === 405) return true;
  const body = error.body as { error?: unknown } | null;
  return error.status === 409 && body?.error === "invite_friend_off";
}

export const useInviteFriend = create<InviteFriendState>((set, get) => ({
  mode: "unknown",
  loading: false,
  view: null,
  ownerId: null,
  error: null,
  load: async () => {
    const ownerId = useSession.getState().user?.id ?? null;
    if (!ownerId) return get().mode;
    const mine = ++sequence;
    if (get().ownerId !== ownerId) set({ view: null, mode: "unknown", ownerId });
    set({ loading: true, error: null });
    try {
      let read = await api.getInviteFriend();
      let view = inviteFriendView(read);
      // The code is made the first time the screen opens, as before.
      if (view && !view.code) {
        read = await api.createInviteFriendCode(await installationId());
        view = inviteFriendView(read);
      }
      if (mine !== sequence || useSession.getState().user?.id !== ownerId) return get().mode;
      const mode: InviteFriendMode = view ? "on" : "off";
      set({ mode, view, loading: false });
      return mode;
    } catch (error) {
      if (mine !== sequence) return get().mode;
      if (isOff(error)) {
        set({ mode: "off", view: null, loading: false });
        return "off";
      }
      set({
        mode: get().view ? "error" : get().mode === "off" ? "off" : "error",
        loading: false,
        error: userFacingError(error, "Could not load your invite link. Try again."),
      });
      return get().mode;
    }
  },
  reset: () => {
    sequence++;
    set({ mode: "unknown", loading: false, view: null, ownerId: null, error: null });
  },
}));
