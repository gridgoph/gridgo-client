import { Platform } from "react-native";

type ClerkStatusListener = (status: string) => void;
type ClerkRequest = { signal?: AbortSignal | null };
type ReloadableClerk = {
  loaded?: boolean;
  __internal_onBeforeRequest?: (callback: (request: ClerkRequest) => void) => void;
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

/** Clerk's whole load, retries included. Nothing below it times out. */
export const CLERK_LOAD_DEADLINE_MS = 15_000;

const bounded = new WeakSet<object>();

/**
 * End a Clerk load that never answers. A request lost on the wire can hang for
 * good, and a second load beside it could be undone by the first one failing
 * late. So the first is ended: Clerk reports it failed, and the retry follows.
 * Call it before `ClerkProvider` starts the load. Requests after it are free.
 */
export function boundClerkLoad(instance: unknown): void {
  const clerk = instance as ReloadableClerk | null | undefined;
  if (!clerk?.__internal_onBeforeRequest || !clerk.on || bounded.has(clerk)) return;
  bounded.add(clerk);
  let load: { controller: AbortController; timer: ReturnType<typeof setTimeout> } | null = null;
  const end = () => {
    if (load) clearTimeout(load.timer);
    load = null;
  };
  clerk.on("status", (status) => {
    if (status !== "loading") end();
  });
  clerk.__internal_onBeforeRequest((request) => {
    if (clerk.loaded) return;
    if (!load) {
      const controller = new AbortController();
      load = { controller, timer: setTimeout(() => controller.abort(), CLERK_LOAD_DEADLINE_MS) };
    }
    request.signal = load.controller.signal;
  });
}
