import { joinTokenInPath } from "@/lib/memberships";
import { inviteTokenInPath, usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { requestInPath, useOrderResume } from "@/store/orderResume";
import { usePendingJoin } from "@/store/pendingJoin";
import { pageInPath, usePendingPage } from "@/store/pendingPage";
import { useSession } from "@/store/session";

/**
 * Every link the system opens the app with passes through here first
 * (Expo Router `redirectSystemPath`). Nobody is signed in when a link starts
 * the app, not even a client whose session is about to come back, so the link
 * is held and opened once they are. The path itself is left unchanged.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    // Signed in, the link opens its page directly.
    if (useSession.getState().user) return path;
    const token = inviteTokenInPath(path);
    const join = joinTokenInPath(path);
    const request = requestInPath(path);
    const page = pageInPath(path);
    if (token) usePendingGroupInvite.getState().hold(token);
    else if (join) usePendingJoin.getState().hold(join);
    else if (request) useOrderResume.getState().hold(request);
    else if (page) usePendingPage.getState().hold(page);
  } catch {
    // A link is never refused because it could not be remembered.
  }
  return path;
}
