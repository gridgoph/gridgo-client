import type { Href, useRouter } from "expo-router";

/**
 * Going back to a tab from a screen pushed above the tab shell.
 *
 * The root stack keeps the shell at the bottom, and `replace`, `navigate` and
 * `push` to a `/(tabs)/…` address from a screen above it do not return to that
 * shell: they put a second one on top. Back from Home then walks into the
 * screens the person just left, and every tab is mounted and loaded twice.
 * `dismissTo` pops to the shell that is already there and opens the tab on it,
 * so its scroll position and loaded lists are kept.
 *
 * `canDismiss` is true only while something sits above the bottom of the root
 * stack. Without it there is no shell to pop to, so each helper falls back to
 * the call that was right for that case before.
 */
type TabRouter = Pick<ReturnType<typeof useRouter>, "canDismiss" | "dismissTo" | "replace" | "navigate">;

/** From a pushed screen: pop to the shell, or take its place when a link opened this screen alone. */
export function leaveToTab(router: TabRouter, tab: Href) {
  if (router.canDismiss()) router.dismissTo(tab);
  else router.replace(tab);
}

/** From a component drawn both inside a tab and on a pushed screen: pop to the shell, or switch tab. */
export function openTab(router: TabRouter, tab: Href) {
  if (router.canDismiss()) router.dismissTo(tab);
  else router.navigate(tab);
}

type StateRoute = { name?: string; params?: Record<string, unknown>; state?: NavigationShape };
type NavigationShape = { index?: number; routes?: StateRoute[] };

function frontOf(state: NavigationShape | undefined): StateRoute | undefined {
  const routes = state?.routes;
  return routes?.[state?.index ?? routes.length - 1];
}

/**
 * The address of the root-stack screen in front, from the router's segments
 * and root state: `["order", "[id]"]` with `{ id: "abc" }` is `/order/abc`.
 * Null when it cannot be told, which callers treat as "not the same screen".
 */
export function pathInFront(segments: readonly string[], rootState: unknown): string | null {
  let route = frontOf(rootState as NavigationShape | undefined);
  // Expo Router wraps the app's own root navigator in one route.
  if (route?.name === "__root") route = frontOf(route.state);
  if (!route || segments.length === 0) return null;
  const parts: string[] = [];
  for (const segment of segments) {
    const dynamic = /^\[(.+)\]$/.exec(segment);
    if (!dynamic) {
      parts.push(segment);
      continue;
    }
    const value = route.params?.[dynamic[1]];
    if (typeof value !== "string") return null;
    parts.push(value);
  }
  return `/${parts.join("/")}`;
}

/**
 * Opening the screen a tapped notification names.
 *
 * A plain `push` doubled two things. A notice that opens a tab, tapped while a
 * pushed screen was in front, stacked a second tab shell (see above). And a
 * notice for the order already in front pushed a second copy of it, so Back
 * showed the same order again. An address with a query (a receipt that prints
 * on arrival) is always opened: the query is the point of the tap.
 */
export function openFromNotification(
  router: TabRouter & Pick<ReturnType<typeof useRouter>, "push">,
  destination: string,
  inFront: string | null,
) {
  if (destination.startsWith("/(tabs)/")) openTab(router, destination as Href);
  else if (destination !== inFront) router.push(destination as Href);
}
