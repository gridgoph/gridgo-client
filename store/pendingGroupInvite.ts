import { createPendingToken } from "@/store/pendingToken";

/**
 * A group invite link that opened the app before anyone was signed in
 * (gridgo-client#450). The signed-out stack has no join screen, so the token
 * waits here until the signed-in shell can open it. The join screen clears it.
 */
export const usePendingGroupInvite = createPendingToken("gridgo.client.pendingGroupInvite.v1");

/** The invite token in an app path (`/express/group/join/<token>`), if it is one. */
export function inviteTokenInPath(path: string): string | null {
  const match = /(?:^|\/)express\/group\/join\/([-\w]{20,128})(?:[/?#]|$)/.exec(path);
  return match ? match[1] : null;
}
