/**
 * Where a friend's invite code comes from on first open (gridgo-api#596,
 * decided 11 December 2026): the Play install referrer on Android, the invite
 * page's copied link on iPhone. Both are read once per installation, only
 * while nobody is signed in, and only while GRIDGO runs Invite a friend.
 *
 * Never throws: a phone that cannot read either still has the Invite code
 * field at sign-up.
 */

import { Clipboard, Platform } from "react-native";

import { inviteCodeFromClipboard, inviteCodeFromReferrer } from "@/lib/inviteFriend";

type ApplicationNative = { getInstallReferrerAsync?: () => Promise<string> };

/**
 * expo-application, required on use rather than at import: a build without
 * the native module (web, an old development client) costs the referrer, never
 * the app.
 */
function applicationNative(): ApplicationNative | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-application") as ApplicationNative;
  } catch {
    return null;
  }
}

export type HandoverReaders = {
  platform: string;
  installReferrer: () => Promise<string | null>;
  clipboard: () => Promise<string | null>;
};

export const defaultHandoverReaders: HandoverReaders = {
  platform: Platform.OS,
  installReferrer: async () => {
    const read = applicationNative()?.getInstallReferrerAsync;
    return read ? await read() : null;
  },
  clipboard: () => Clipboard.getString(),
};

/** The code handed over on this platform, or null. */
export async function readHandoverCode(readers: HandoverReaders = defaultHandoverReaders): Promise<string | null> {
  try {
    if (readers.platform === "android") return inviteCodeFromReferrer(await readers.installReferrer());
    if (readers.platform === "ios") return inviteCodeFromClipboard(await readers.clipboard());
  } catch {
    // The Play Store service unreachable, a refused paste: the field remains.
  }
  return null;
}
