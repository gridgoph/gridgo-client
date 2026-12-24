import { Platform } from "react-native";

import { joinTokenInPath } from "@/lib/memberships";
import { linkMark, requestInPath, useOrderResume } from "@/store/orderResume";
import { inviteTokenInPath, usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { usePendingJoin } from "@/store/pendingJoin";
import { pageInPath, usePendingPage } from "@/store/pendingPage";

/**
 * Forgets whatever link waits to be opened. Another link was tapped after it,
 * or the client is taken back to their own work instead.
 */
export function dropHeldLink(): void {
  usePendingGroupInvite.getState().clear();
  usePendingJoin.getState().clear();
  useOrderResume.getState().takeLink();
  usePendingPage.getState().clear();
}

/** Whether a link still waits to be opened. */
export function linkIsHeld(): boolean {
  return !!(usePendingGroupInvite.getState().token || usePendingJoin.getState().token
    || useOrderResume.getState().link || usePendingPage.getState().path);
}

/** Keeps a link until someone is signed in. Only the last one tapped waits. */
export function holdLink(path: string, initial: boolean): void {
  const token = inviteTokenInPath(path);
  const join = joinTokenInPath(path);
  const request = requestInPath(path);
  const page = pageInPath(path);
  if (!token && !join && !request && !page) return;
  dropHeldLink();
  if (token) usePendingGroupInvite.getState().hold(token);
  else if (join) usePendingJoin.getState().hold(join);
  else if (request) useOrderResume.getState().hold(request);
  else if (page) usePendingPage.getState().hold(page);
  // Only Android hands a closed app the link it was first opened with again.
  useOrderResume.setState(initial && Platform.OS === "android" ? { opener: linkMark(path), tapped: false } : { tapped: true });
}
