import { shopIntent } from "@/lib/shopCode";
import { useDesignPreview } from "@/store/designPreview";
import { holdLink } from "@/store/heldLink";
import { useSession } from "@/store/session";

/**
 * Every link the system opens the app with passes through here first
 * (Expo Router `redirectSystemPath`). Nobody is signed in when a link starts
 * the app, not even a client whose session is about to come back, so the link
 * is held and opened once they are. Shop signs map to the gated scanner.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    const shop = shopIntent(path);
    if (shop) {
      const gate = useDesignPreview.getState();
      if (useSession.getState().user && !gate.checking) return gate.enabled ? shop : null;
      holdLink(shop, initial);
      return initial ? "/" : null;
    }
    // Signed in, the link opens its page directly.
    if (useSession.getState().user) return path;
    holdLink(path, initial);
  } catch {
    // A link is never refused because it could not be remembered.
  }
  return path;
}
