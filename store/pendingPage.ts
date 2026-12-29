import { create } from "zustand";

/**
 * The page a link opened the app on, while nobody is signed in yet.
 *
 * Every launch starts signed out until the session is restored, and the root
 * stack has no signed-in page to show then: it opens Welcome, and the session
 * lands on Home. So the page waits here for the tab shell, as an invite does.
 *
 * In memory only: it opens at a later launch only if Android repeats the link
 * itself (`hooks/useHeldLinkTurn.ts`). It goes when an account leaves
 * (`store/session.ts`), so nobody else opens it.
 */
type PendingPageState = {
  path: string | null;
  hold: (path: string) => void;
  take: () => string | null;
  clear: () => void;
};

export const usePendingPage = create<PendingPageState>()((set, get) => ({
  path: null,
  hold: (path) => set({ path }),
  take: () => {
    const { path } = get();
    if (path) set({ path: null });
    return path;
  },
  clear: () => set({ path: null }),
}));

const TABS = ["account", "notifications", "orders", "organizations"];

/**
 * The signed-in pages a link may wait for, by the first part of their address.
 * `store/__tests__/pendingPage.test.ts` fails when a new page is in neither
 * this list nor its list of pages that never wait.
 */
export const LINKED_PAGES = [
  ...TABS, "account-details", "approval", "business-apply", "change-email", "change-password", "chat", "checkout",
  "delete-account", "docs", "express", "founding-tester", "inbox", "invite", "join", "legal", "mission", "my-files",
  "my-orgs", "officer-handover", "order", "organization", "play-optin", "priorities", "privacy", "quotes",
  "report-problem", "request", "samples", "scan", "saved-place", "saved-places", "services", "settings", "statement-period",
  "vouchers", "whats-new",
];

/**
 * The app's own page in a link, as an address inside the app, or null. The
 * result always starts with one of the names above, so a link can never lead
 * out of the app.
 */
export function pageInPath(link: string): string | null {
  // `gridgoclient://order/1` names the page first; Expo Go puts it after `/--/`.
  const inside = /^exps?:\/\//.test(link) ? link.split("/--/")[1] : link.replace(/^gridgoclient:\/\//, "/");
  const [, name, rest = ""] = /^\/*(?:\(tabs\)\/)?([a-z][a-z-]*)((?:[/?#].*)?)$/.exec(inside ?? "") ?? [];
  if (!name || !LINKED_PAGES.includes(name)) return null;
  // Published documents are public and the agreement screen opens by itself.
  if (name === "legal" && /^\/+[^/?#]/.test(rest)) return null;
  return `/${TABS.includes(name) ? "(tabs)/" : ""}${name}${rest}`;
}
