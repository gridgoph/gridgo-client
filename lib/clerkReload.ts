import { Platform } from "react-native";

type ClerkStatusListener = (status: string) => void;
type ReloadableClerk = {
  status?: string;
  on?: (event: "status", listener: ClerkStatusListener) => void;
  off?: (event: "status", listener: ClerkStatusListener) => void;
  loadHeadlessClerk?: () => void;
};

/**
 * Hear that Clerk could not load. On a phone it gives up a few seconds into a
 * launch with no connection and stays failed; a browser reloads the page.
 */
export function onClerkLoadFailed(clerk: unknown, failed: () => void): () => void {
  if (Platform.OS === "web") return () => undefined;
  const source = clerk as ReloadableClerk;
  const listener: ClerkStatusListener = (status) => {
    if (status === "error") failed();
  };
  if (source.status === "error") failed();
  source.on?.("status", listener);
  return () => source.off?.("status", listener);
}

/**
 * Load Clerk again after it failed. Its React wrapper has no public retry, and
 * loading the inner instance alone leaves the wrapper, and `useAuth`, unloaded.
 * `useClerkApiSession-clerk-down.test.tsx` runs this against the real package.
 */
export function reloadClerk(clerk: unknown): boolean {
  const source = clerk as ReloadableClerk;
  if (typeof source.loadHeadlessClerk !== "function") return false;
  source.loadHeadlessClerk();
  return true;
}
