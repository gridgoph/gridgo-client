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
