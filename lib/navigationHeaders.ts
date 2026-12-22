import { createElement } from "react";
import { getFocusedRouteNameFromRoute, type RouteProp } from "expo-router/react-navigation";
import { Platform } from "react-native";

import { TABS } from "@/constants/tabs";

import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { PushedHeaderActions } from "@/components/PushedHeaderActions";
import { PushedStackHeader } from "@/components/PushedStackHeader";
import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";
import { HeaderThemeButton } from "@/components/HeaderThemeButton";

/**
 * Header options for screens pushed above the tab shell.
 *
 * **1. The back control is the bare chevron.**
 * On iOS, the native stack labels the back control with the previous screen's
 * title. The tab group route is the filesystem name `(tabs)`, which must never
 * reach the user. Order (and similar) can also be opened from more than one
 * tab, so a single origin label would be a lie.
 *
 * `headerBackButtonDisplayMode: "minimal"` solves both: it renders the chevron
 * alone, so no origin title — least of all `(tabs)` — can ever appear there.
 * This file briefly set `headerBackTitle: "Back"` instead, after riders
 * reported missing the bare chevron; the captain has since overruled that and
 * asked for the chevron. Keep `minimal` — dropping it does not merely change
 * the wording, it hands the label back to the previous screen's title.
 *
 * Android uses the React Navigation Header's platform back arrow.
 *
 * **2. The band always carries a title.**
 * A pushed screen costs a full header bar — 44pt on iOS, 56dp on Android, on
 * top of the status inset — whether or not anything is written in it. With
 * `title: ""` the client got that bar containing a back chevron and otherwise
 * nothing, sitting above the screen's own large heading: the space was spent
 * and bought nothing. Hiding the header instead would reclaim almost none of
 * it, because an in-content back control needs a 44pt row of its own; so the
 * band stays and earns its keep by naming where the client is.
 *
 * **3. Android edge-to-edge applies the status inset once.**
 * PushedStackHeader owns the Android inset; see its local layout invariant.
 * Keep it paired with androidEdgeToEdgeHeaderOptions on pushed routes and
 * spread those options onto the root Stack. The flag alone does not install
 * the replacement header. iOS keeps its native header.
 *
 * Android also supplies HeaderThemeButton through headerRight so the control
 * belongs to the title row, outside the screen's scrolling content.
 *
 * **4. Pushed screens carry the notification bell (#230) outside chat.**
 * The tab bar holds the bell on tab screens; a pushed screen hides the tab
 * bar, so its header carries `HeaderNotificationBell` instead — beside the
 * theme control on Android, alone on iOS. It draws nothing signed out. The
 * inbox it opens passes `{ bell: false }`: a bell on the inbox would only
 * push the inbox again. A screen reachable signed out, or while terms wait,
 * passes `inboxOpen`: iOS 26 draws its glass circle around any header item,
 * so a bell that draws nothing left an empty button there.
 *
 * The title is a required argument rather than a spread-in default so the
 * omission cannot happen again: `pushedScreenOptions("")` does not compile,
 * and an all-whitespace title throws at startup.
 * Pick a title that does not repeat the screen's own heading. A headerless
 * predecessor still needs a title for a pushed child's back-control fallback.
 * lib/__tests__/pushedRouteLayout.test.ts renders the root layout to check
 * effective header options for reachable signed-in and signed-out routes.
 */

/**
 * Shared native-stack status-bar configuration. The Android header replacement
 * is installed separately by pushedScreenOptions; see the contract above.
 */
export const androidEdgeToEdgeHeaderOptions = {
  statusBarTranslucent: true,
} as const;

/** A string literal type that rejects the empty string at compile time. */
type NonEmptyTitle<T extends string> = T extends "" ? never : T;

// The navigator calls headerRight inline. Mount hook-using controls in their own components.
export const themeHeaderRight = () => createElement(HeaderThemeButton);
const bellHeaderRight = () => createElement(HeaderNotificationBell);

export function pushedScreenOptions<T extends string>(
  title: NonEmptyTitle<T>,
  { bell = true, inboxOpen = true }: { bell?: boolean; inboxOpen?: boolean } = {},
) {
  if (!title.trim()) {
    throw new Error(
      "A pushed screen needs a header title: the band is drawn either way, so an " +
        "empty one is space the client pays for and cannot read.",
    );
  }

  return {
    title,
    headerBackButtonDisplayMode: "minimal" as const,
    ...androidEdgeToEdgeHeaderOptions,
    header: Platform.OS === "android" ? PushedStackHeader : undefined,
    headerRight:
      Platform.OS === "android"
        ? bell
          ? PushedHeaderActions
          : themeHeaderRight
        : bell && inboxOpen
          ? bellHeaderRight
          : undefined,
  };
}

export function serviceScreenOptions() {
  return { ...pushedScreenOptions("Services"), headerRight: serviceHeaderRight };
}

/**
 * The tab shell's own options. Its header is hidden, but its title is what a
 * screen pushed above it uses as its back label — the web and Android back
 * control is announced "<title>, back". A fixed "GRIDGO" made every pushed
 * screen say "GRIDGO, back" (dev end-to-end run, 6 Dec), so the title follows
 * the tab the client was on: "Orders, back". Never the filesystem `(tabs)`.
 */
export function tabShellOptions({ route }: { route: RouteProp<Record<string, object | undefined>, string> }) {
  const focused = getFocusedRouteNameFromRoute(route) ?? "home";
  const tab = TABS.find((row) => row.name === focused);
  return { headerShown: false, title: tab?.label ?? "Home" };
}
