import { RequiredUpdate } from "@/components/RequiredUpdate";
import { useDesignPreviewCheck } from "@/hooks/useDesignPreviewCheck";
import { useDesignPreview } from "@/store/designPreview";
import { expressHeaderOptions } from "@/components/express/ExpressChrome";
import { ReceiptOcrHost } from "@/components/ReceiptOcrHost";
import { useGridgoCharges } from "@/hooks/useGridgoCharges";
import { useLiveNotifications } from "@/hooks/useLiveNotifications";
import { useUpdateNudge } from "@/hooks/useUpdateNudge";
import { useSupportChatUnread } from "@/hooks/useSupportChatUnread";
import { useAccountTheme } from "@/hooks/useAccountTheme";
import { ClerkProvider, getClerkInstance } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import "../global.css";

import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
  type Theme,
} from "expo-router/react-navigation";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";

import { AppUpdateSheet } from "@/components/AppUpdateSheet";
import { foundingUserHeaderRight } from "@/components/FoundingUserHeaderActions";
import { BrandIntro } from "@/components/BrandIntro";
import { CallOverlay } from "@/components/call/CallOverlay";
import { CheckoutExitQuestion } from "@/components/CheckoutExitQuestion";
import { FoundingTesterCelebration } from "@/components/FoundingTesterCelebration";
import { OverlayErrorBoundary } from "@/components/OverlayErrorBoundary";
import { PromotionClaimSheet } from "@/components/PromotionClaimSheet";
import { PushExplainerSheet } from "@/components/PushExplainerSheet";
import { SessionShell } from "@/components/SessionShell";
import { TourOverlay } from "@/components/TourOverlay";
import { ExpressGuideOverlay } from "@/components/ExpressGuideOverlay";
import { colors, type ThemeName, typography } from "@/constants/theme";
import { useAppFonts } from "@/hooks/useAppFonts";
import { useAppUpdateCheck } from "@/hooks/useAppUpdateCheck";
import { usePlayUpdateCheck } from "@/hooks/usePlayUpdateCheck";
import { boundClerkLoad } from "@/lib/clerkReload";
import { useClerkApiSession } from "@/hooks/useClerkApiSession";
import { useClientPreferences } from "@/hooks/useClientPreferences";
import { usePriorities } from "@/store/priorities";
import { useLegalGate } from "@/hooks/useLegalGate";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import { categoryHeaderTitle } from "@/lib/categoryLook";
import { resolveClerkPublishableKey } from "@/lib/clerkAuth";
import { bounceToIsolatedDevWebHost, GRIDGO_DEV_WEB_HOST } from "@/lib/devWebHost";
import {
  androidEdgeToEdgeHeaderOptions,
  pushedScreenOptions,
  serviceScreenOptions,
  tabShellOptions,
} from "@/lib/navigationHeaders";
import { hasActiveSession } from "@/lib/sessionGuard";
import { legalGateFor, useLegalConsent } from "@/store/legalConsent";
import { useSession } from "@/store/session";
import { requestInPath, useOrderResume } from "@/store/orderResume";
// Side-effect: rehydrate persisted theme preference from AsyncStorage.
import "@/store/theme";
// Side-effect: iPhone text keeps its last line. Runs before the first Text is drawn.
import "@/lib/iosTextSlack";

SplashScreen.preventAutoHideAsync();

// A browser opens every address signed out and lands on Home, so a request
// link is held the way `+native-intent` holds one on a phone.
if (Platform.OS === "web" && typeof window !== "undefined") {
  const request = requestInPath(window.location.pathname + window.location.search);
  if (request) useOrderResume.getState().hold(request);
}

// Hydration is a one-time transition, with no later changes to subscribe to.
const subscribeToHydration = () => () => {};

/** React Navigation reads plain colours, so it gets them from the token file. */
function navigationTheme(scheme: ThemeName): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const token = colors[scheme];

  return {
    ...base,
    dark: scheme === "dark",
    colors: {
      ...base.colors,
      background: token.canvas,
      card: token.surface,
      text: token.textPrimary,
      border: token.outline,
      primary: token.accent,
      notification: token.error,
    },
  };
}

export default function RootLayout() {
  if (bounceToIsolatedDevWebHost(GRIDGO_DEV_WEB_HOST)) {
    return null;
  }

  const publishableKey = resolveClerkPublishableKey(
    Constants.expoConfig?.extra?.clerkPublishableKey,
    __DEV__,
  );

  // The provider below starts the load and gives this same instance its token cache.
  if (Platform.OS !== "web") boundClerkLoad(getClerkInstance({ publishableKey }));

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <AppNavigation />
    </ClerkProvider>
  );
}

function AppNavigation() {
  const scheme = useThemeName();
  const token = useThemeColors();
  const fontsReady = useAppFonts();
  // Session drives Stack.Protected so sign-out / 401 / rejected role all leave
  // the signed-in area from anywhere (tabs + root stack siblings), not only at launch.
  const user = useSession((s) => s.user);
  const isSignedIn = hasActiveSession(user);
  // Terms waiting to be agreed close the ordinary app; the agreement screen,
  // the documents, privacy requests and sign-out stay open (`docs/LEGAL_API.md`).
  const legal = useLegalConsent((state) => legalGateFor(state, user?.id));
  const legalClear = legal === "clear";
  // When the header bell has somewhere to go (HeaderNotificationBell).
  const inboxOpen = isSignedIn && legalClear;
  const prioritiesReady = usePriorities((state) => state.loaded);
  const accountReadsReady = isSignedIn && legalClear && prioritiesReady;

  useClerkApiSession();
  useDesignPreviewCheck();
  const preview = useDesignPreview(s => s.enabled);
  const minimum = useDesignPreview(s => s.required);

  // What this account asked GRIDGO to match on, read once a session exists.
  // The landing ladder waits on it, so it cannot live in the ranking screen.
  useClientPreferences();

  // Whether GRIDGO has terms waiting for this client, on every sign-in and
  // every return to the app. The landing ladder and the guards below read it.
  useLegalGate();

  // Registration, token rotation, and opening the right screen from a tapped
  // notification. Mounted once, above every route, so a tap that launched the
  // app is picked up before any screen has decided anything. It never asks for
  // permission — only a tap on `PushExplainerSheet` or `PushEnableCard` does.
  usePushNotifications();
  useLiveNotifications();
  useUpdateNudge();
  useSupportChatUnread(accountReadsReady);
  // A newer sideloaded release, looked for on launch and on return to the
  // foreground. Not tied to a session: an old build is old signed out too.
  useAppUpdateCheck();

  // Keeps the window behind the navigator on canvas, so theme changes and
  // screen transitions never flash the wrong background.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(token.canvas);
  }, [token.canvas]);

  // Hold the native splash until Satoshi is on the device. A release build
  // embeds the files through the expo-font plugin, so this is the first
  // frame. Expo Go still loads them at runtime; hiding earlier is how the
  // welcome headline painted in the system UI font.
  useEffect(() => {
    if (!fontsReady) return;
    void SplashScreen.hideAsync();
  }, [fontsReady]);

  // The opening plays once per launch, over everything. This layout mounts
  // once, so the flag is the whole gate — no route, no back-stack entry, and
  // nothing about where the launch lands is decided here.
  const [introPlaying, setIntroPlaying] = useState(true);
  // The static renderer has a zero-size window. Mount the animated dots
  // once the browser knows the viewport, before the first client paint.
  const introReady = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  usePlayUpdateCheck(!minimum && !introPlaying && fontsReady);

  // Nothing is laid out until Satoshi is registered (the splash is still up). Android measures a
  // Text once, with whatever face its family name resolves to at that moment, and keeps the
  // measurement for the same string and width: a welcome mounted while Expo Go was still
  // fetching the fonts was measured in the fallback face and then drawn in the wider Satoshi,
  // so "Sign Up" read "Sign", "GRIDGO" read "GRIDG", and Back to it did not help
  // (dev-client-layout-20261218). A browser reflows when a font arrives, and the static web
  // render already reports the fonts loaded, so web never waits.
  if (!fontsReady && Platform.OS !== "web") return null;

  return (
    /*
      Insets synchronously, from the native module, on the very first frame.
      Without `initialWindowMetrics` the provider reports zero until it has
      measured, so every screen shell — and the tab bar's bottom padding —
      lays out once at the wrong size and again a frame later. On a phone that
      is a visible settle as content drops under the status bar.
    */
    /*
      The gesture root. Nothing built on react-native-gesture-handler responds
      on Android without it, and the deadline calendar's month strip is
      dragged: tracking a finger from the UI thread is the difference between
      a page being turned and an animation being played afterwards.

      `Sheet` deliberately stays on PanResponder — a React Native `Modal`
      renders outside this tree, so a gesture detector in one never fires.
      The swipeable rows (`SwipeToRemove`, `NotificationCard`) are not in a
      modal and use gesture-handler.
    */
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {/*
        Every input in the app reads the keyboard through this.

        React Native's own `KeyboardAvoidingView` needs a different `behavior`
        per platform, knows nothing about a scroll view's content inset, and
        never scrolls a focused field into view — so a long form (the request
        stepper, sign-up) could pad its container correctly and still leave the
        field being typed into under the keyboard. `KeyboardProvider` feeds the
        real keyboard frame to `FormScreen`'s aware scroll view, which does
        scroll to the caret, and it works inside a React Native `Modal` (the
        option sheets) as of 1.13.
        Do not pass `statusBarTranslucent` / `navigationBarTranslucent`: Expo's
        Android is edge-to-edge from SDK 54, the library detects that, and
        setting them is what the library warns about. On web every binding is a
        documented no-op, so the aware scroll view is simply a scroll view.
      */}
      <KeyboardProvider>
        <ThemeProvider value={navigationTheme(scheme)}>
          <SessionShell>
            {minimum ? <RequiredUpdate minimum={minimum} /> : <>
            {accountReadsReady ? <AccountBackgroundReads /> : null}
            <Stack
              key={user?.id ?? "signed-out"}
              screenOptions={{
                headerStyle: { backgroundColor: token.canvas },
                headerTintColor: token.textPrimary,
                headerTitleStyle: {
                  fontSize: typography.h3.fontSize,
                  fontFamily: typography.h3.fontFamily,
                },
                headerShadowVisible: false,
                contentStyle: { backgroundColor: token.canvas },
                ...androidEdgeToEdgeHeaderOptions,
              }}
            >
              {/* Launch + public routes stay reachable; index maps session → entry. */}
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Protected guard={!isSignedIn || legalClear}>
                <Stack.Screen name="onboarding" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Screen name="complete-profile" options={{ headerShown: false }} />
              <Stack.Screen
                name="sso-callback"
                options={{ headerShown: false, title: "Signing in" }}
              />
              {/*
                One legal document, by its version. Public: sign-up links to
                it before there is an account, and the agreement screen opens
                it while the rest of the app is closed.
              */}
              <Stack.Screen name="legal/[versionId]" options={pushedScreenOptions("Legal", { inboxOpen })} />

              <Stack.Protected guard={!isSignedIn}>
                {/*
                  Welcome is the door and has no back destination, so its
                  header stays hidden. The title still matters: it is what a
                  pushed screen's back control falls back to. Login and signup
                  use the platform back — the same bare chevron as every other
                  pushed screen — rather than a custom round control.
                */}
                <Stack.Screen
                  name="(auth)/welcome"
                  options={{ headerShown: false, title: "Welcome" }}
                />
                <Stack.Screen
                  name="(auth)/login"
                  options={pushedScreenOptions("Sign in", { inboxOpen })}
                />
                <Stack.Screen
                  name="(auth)/signup"
                  options={pushedScreenOptions("Sign up", { inboxOpen })}
                />
                <Stack.Screen
                  name="(auth)/finish-sign-in"
                  options={pushedScreenOptions("Finish signing in", { inboxOpen })}
                />
              </Stack.Protected>

              {/*
                Signed-in area. When the guard flips false (logout, 401, role reject),
                Expo Router removes these history entries so Android back cannot re-enter.
                Covers root-stack pushes outside (tabs): order/[id], design-system.
              */}
              {/*
                Terms waiting to be agreed. While they are, this is the only
                signed-in screen besides the documents, privacy and sign-out,
                and it has no back: the guard below has closed what it would go
                back to.
              */}
              <Stack.Protected guard={isSignedIn && !legalClear}>
                <Stack.Screen
                  name="legal/review"
                  options={{ headerShown: false, title: "Terms", gestureEnabled: false }}
                />
              </Stack.Protected>

              {/*
                Open to every signed-in client, including one with terms still
                to agree to: reading the documents, asking about their data and
                deleting the account must never wait behind a checkbox.
              */}
              <Stack.Protected guard={isSignedIn}>
                <Stack.Screen name="legal/index" options={pushedScreenOptions("Legal & Privacy", { inboxOpen })} />
                <Stack.Screen name="privacy/index" options={pushedScreenOptions("Your data", { inboxOpen })} />
                <Stack.Screen name="privacy/request" options={pushedScreenOptions("Your data", { inboxOpen })} />
                {/*
                  Reached from Your data and from Danger zone on Your details.
                  It asks for the password (or an emailed code) before anything
                  is sent.
                */}
                <Stack.Screen
                  name="delete-account"
                  options={pushedScreenOptions("Delete account", { inboxOpen })}
                />
              </Stack.Protected>

              <Stack.Protected guard={isSignedIn && legalClear}>
                {/*
                  The tab shell draws its own per-tab headers, so its header is
                  hidden — but it still carries a title: the open tab's, which a
                  pushed screen's back control is announced with ("Orders,
                  back"), and never the filesystem name `(tabs)`.
                */}
                <Stack.Screen name="(tabs)" options={tabShellOptions} />
                <Stack.Screen name="services" options={serviceScreenOptions()} />
                {/*
                  Home's Docs circle. A pushed screen like every other, never a
                  hidden tab: it slides in, carries the stack's Back and header,
                  and Back or the swipe returns to Home.
                */}
                <Stack.Screen name="docs" options={pushedScreenOptions("Docs")} />
                {/*
                  Choosing what to print: two screens of one flow, so the band
                  names the flow rather than the screen. Neither title repeats the
                  heading below it — "New request" says what picking a category
                  leads to, which is the thing a client browsing in from Home does
                  not otherwise know.
                */}
                <Stack.Screen
                  name="request/category"
                  options={pushedScreenOptions("New request")}
                />
                {/*
                  The Home circle's short name ("Prototype"), never the full
                  catalogue name: "Marketing & promotional collateral" would be
                  truncated to nonsense in a header (UX review C-14).
                */}
                <Stack.Screen
                  name="request/[category]"
                  options={({ route }) => pushedScreenOptions(categoryHeaderTitle((route.params as { category?: unknown } | undefined)?.category))}
                />
                <Stack.Screen name="priorities" options={pushedScreenOptions("Printer priorities")} />
                {/*
                  Where the job goes, asked before the match when the client put
                  distance first. Part of the same flow as the category screens,
                  so it carries the same band.
                */}
                <Stack.Screen
                  name="request/where"
                  options={pushedScreenOptions("Delivery address")}
                />
                {/*
                  GRIDGO's match: the Top Pick and the other listings that can
                  make the date. The band names the choice being made, since
                  the screen opens on the ranking row rather than a heading.
                */}
        {/*
          The deadline, asked before any shop is chosen. It is the one question
          that means the same thing at every shop, so the only one that can
          decide which of them are offered at all.
        */}
        {/*
          "How soon do you need it?" before a document or plan order picks
          its files: Express now, or the regular flow below.
        */}
        <Stack.Screen
          name="request/how-soon"
          options={pushedScreenOptions("New request")}
        />
        <Stack.Screen
          name="request/when"
          options={pushedScreenOptions("Due date")}
        />
                {/*
                  Delivery or pick-up, straight after the date and before the
                  match, because the match is measured from that point (#158).
                */}
                <Stack.Screen
                  name="request/fulfilment"
                  options={pushedScreenOptions("Delivery method")}
                />
                {/*
                  Confirm or re-rank what this one job matches on — after the
                  date, and again from "Change" on the match.
                */}
                <Stack.Screen
                  name="request/rank"
                  options={pushedScreenOptions("Your priorities")}
                />
                {/*
                  GRIDGO matches the job and the client never sees a shop, so
                  the title never asks them to choose a supplier.
                */}
                <Stack.Screen
                  name="request/match"
                  options={pushedScreenOptions("Your match")}
                />
                {/*
                  Checkout's "Add more from Shop A": what that shop group can
                  still take, instead of the category picker (#267).
                */}
                <Stack.Screen
                  name="request/add-more"
                  options={pushedScreenOptions("Add more")}
                />
                <Stack.Screen
                  name="request/listing"
                  options={pushedScreenOptions("Print details")}
                />
                <Stack.Screen
                  name="request/artwork"
                  options={pushedScreenOptions("Artwork")}
                />
                {/*
                  Operations. Header only, never a tab: this is correspondence
                  about work already in flight, not one of the four places the
                  app lives. The band names the area; the screen names the desk.
                */}
                <Stack.Screen name="chat/index" options={{ ...pushedScreenOptions("Chats"), headerRight: undefined }} />
                <Stack.Screen name="chat/[thread]" options={{ ...pushedScreenOptions("Chats"), headerRight: undefined }} />
                <Stack.Screen name="checkout" options={pushedScreenOptions("Checkout")} />
                <Stack.Screen
                  name="express/index"
                  options={{ ...pushedScreenOptions("Express", { bell: false }), ...expressHeaderOptions }}
                />
                {/*
                  Group Express (gridgo-client#450–#452): start, the invite a
                  link opens, the group itself, and the host's one checkout.
                */}
                <Stack.Screen
                  name="express/group/new"
                  options={{ ...pushedScreenOptions("New group", { bell: false }), ...expressHeaderOptions }}
                />
                <Stack.Screen
                  name="express/group/join/[token]"
                  options={{ ...pushedScreenOptions("Join group", { bell: false }), ...expressHeaderOptions }}
                />
                <Stack.Screen
                  name="express/group/[id]"
                  options={{ ...pushedScreenOptions("Group order", { bell: false }), ...expressHeaderOptions }}
                />
                <Stack.Screen
                  name="express/group/checkout"
                  options={{ ...pushedScreenOptions("Checkout", { bell: false }), ...expressHeaderOptions }}
                />
                <Stack.Screen
                  name="express/order/[id]"
                  options={{ ...pushedScreenOptions("Order", { bell: false }), ...expressHeaderOptions }}
                />
                <Stack.Screen name="order/cash-repayment" options={pushedScreenOptions("Cash repayment")} />
                <Stack.Screen name="order/[id]" options={pushedScreenOptions("Order")} />
                <Stack.Screen
                  name="order/receipt"
                  options={pushedScreenOptions("Receipt")}
                />
                <Stack.Screen
                  name="order/physical-invoice"
                  options={pushedScreenOptions("Physical invoice")}
                />
                {/* The delivery acknowledgement receipt, issued at the door (gridgo-rider#152). */}
                <Stack.Screen
                  name="order/acknowledgement-receipt"
                  options={pushedScreenOptions("Delivery receipt")}
                />
                {/*
                  Approving an order (gridgo-client#248): the record of what
                  was approved, the received-sample approval, and the screen
                  the client signs on — a page of its own that never scrolls,
                  so nothing competes with the pen.
                */}
                <Stack.Screen
                  name="order/approval"
                  options={pushedScreenOptions("Approval record")}
                />
                <Stack.Screen
                  name="order/approve-sample"
                  options={pushedScreenOptions("Approve the sample")}
                />
                <Stack.Screen name="approval/sign" options={pushedScreenOptions("Sign to approve")} />
                {/* The client and their rider, during one delivery (#198). */}
                <Stack.Screen
                  name="order/delivery-chat"
                  options={{ ...pushedScreenOptions("Messages"), headerRight: undefined }}
                />
                {/* The live tracker every order carries (83C6494A); the title names the order. */}
                <Stack.Screen name="order/tracker" options={pushedScreenOptions("Order")} />
                {/* The client and the print shop, through GRIDGO, while the order is made (#246). */}
                <Stack.Screen
                  name="order/shop-chat"
                  options={{ ...pushedScreenOptions("Messages"), headerRight: undefined }}
                />
                {/*
                  Refunds are pushed screens, not sheets: the request carries
                  uploads and a long explanation, and the status screen is a
                  record the client comes back to.
                */}
                <Stack.Screen name="order/refund" options={pushedScreenOptions("Refund")} />
                <Stack.Screen
                  name="order/refund-request"
                  options={pushedScreenOptions("Request a refund")}
                />
                <Stack.Screen
                  name="order/refund-account"
                  options={pushedScreenOptions("Receiving account")}
                />
                {/* The one delivery-pin change: a map, a search and a price (report 6C8DE953). */}
                <Stack.Screen
                  name="order/delivery-pin"
                  options={pushedScreenOptions("Change delivery pin")}
                />
                {/*
                  Asking for a change to a proof: a transparent modal, and the
                  screen draws its own surface down to the screen edge, the
                  home-indicator inset inside it, like `components/Sheet.tsx`.
                  Neither platform's part-height form sheet holds up here:
                  iOS 26 floats it short of the screen bottom, and on Android
                  the keyboard opened with no form in view (rel731 A-41).
                */}
                <Stack.Screen
                  name="order/request-changes"
                  options={{
                    presentation: "transparentModal",
                    animation: "fade",
                    headerShown: false,
                    contentStyle: { backgroundColor: "transparent" },
                  }}
                />
                {/*
                  Rating a finished job. It was a content-sized sheet like the
                  proof-change ask, and on a phone three star questions plus a
                  note outgrew the sheet with no way to scroll to the button.
                  So it is an ordinary pushed screen with the checkout's shape:
                  a scrolling form under a pinned commit bar.
                */}
                <Stack.Screen name="order/rate" options={pushedScreenOptions("Rate this order")} />
                {/*
                  The post-order survey (report 81CA4493): the checkout's shape
                  again — one scrolling page under a pinned bar that carries
                  the reward meter and "Send".
                */}
                <Stack.Screen name="order/survey" options={pushedScreenOptions("Order survey")} />
                {/*
                  "Share your GRIDGO moment" (gridgo-client#341): the story
                  picture fills the screen, so it owns its top edge and its own
                  close control. The back gesture closes it like the cross.
                */}
                <Stack.Screen
                  name="order/share"
                  options={{ headerShown: false, title: "Share", presentation: "fullScreenModal", animation: "slide_from_bottom" }}
                />
                <Stack.Screen
                  name="design-system"
                  options={pushedScreenOptions("Design system")}
                />
                <Stack.Screen name="settings" options={pushedScreenOptions("Settings")} />
                {/*
                  The inbox a pushed screen's bell opens, over that screen (#230).
                  No bell of its own: it would only push the inbox again.
                */}
                <Stack.Screen
                  name="inbox"
                  options={pushedScreenOptions("Alerts", { bell: false })}
                />
                <Stack.Screen name="whats-new" options={pushedScreenOptions("What's new")} />
                {/*
                  The account's own details. The band names the screen, so the
                  form below it opens straight on the record rather than
                  spending a display heading repeating the header.
                */}
                <Stack.Screen
                  name="account-details"
                  options={pushedScreenOptions("Your details")}
                />
                {/*
                  Grab-shaped list of Home / Work / named drop-offs. The band
                  names the list; Add home / Add work are the rows, and the
                  editor they open carries its own heading.
                */}
                <Stack.Screen
                  name="saved-places"
                  options={pushedScreenOptions("Saved Places")}
                />
                <Stack.Screen
                  name="saved-place"
                  options={pushedScreenOptions("Delivery address")}
                />
                {/* The artwork the client chose to keep (gridgo-client#334), from Account and the Artwork step. */}
                <Stack.Screen name="my-files" options={pushedScreenOptions("My files")} />
                {/*
                  Quotes for custom signage and 3D printing (gridgo-api#226),
                  from Account, the "+" sheet, the category screens and the inbox.
                */}
                <Stack.Screen name="quotes/index" options={pushedScreenOptions("Quotes")} />
                <Stack.Screen name="quotes/new" options={pushedScreenOptions("Quotes")} />
                <Stack.Screen name="quotes/[id]" options={pushedScreenOptions("Quote")} />
                {/* Sample First (gridgo-api#222), from Account, a sample order and a batch order. */}
                <Stack.Screen name="samples/index" options={pushedScreenOptions("Samples")} />
                <Stack.Screen name="samples/[id]" options={pushedScreenOptions("Sample")} />
                {/* The voucher wallet (gridgo-api#204), from Account. */}
                <Stack.Screen name="vouchers" options={pushedScreenOptions("Vouchers")} />
                {/* Organization members, the member's side (#475). */}
                <Stack.Screen name="my-orgs/index" options={pushedScreenOptions("My orgs")} />
                <Stack.Screen name="my-orgs/card" options={pushedScreenOptions("Member card")} />
                <Stack.Screen name="my-orgs/join" options={pushedScreenOptions("Join an org")} />
                <Stack.Screen name="join/[token]" options={pushedScreenOptions("Join an org")} />
                {/* Founding Tester invites (client#323), from the path card and Account. */}
                <Stack.Screen name="invite" options={pushedScreenOptions("Invite a friend")} />
                {/* The five mission steps and the voucher (client#335), from Home and the "+" sheet. */}
                <Stack.Screen
                  name="founding-tester"
                  options={{ ...pushedScreenOptions("Founding User"), headerRight: foundingUserHeaderRight }}
                />
                <Stack.Screen
                  name="mission"
                  options={{
                    ...pushedScreenOptions("Founding User"),
                    headerRight: foundingUserHeaderRight,
                    animation: "slide_from_bottom",
                  }}
                />
                <Stack.Screen name="play-optin" options={pushedScreenOptions("Play tester")} />
                {/*
                  The two halves of the sign-in that take steps rather than
                  keystrokes. The band names the thing being changed, because
                  each screen's own heading says what is being done to it —
                  "Change your sign-in email" under a band reading "Email".
                */}
                <Stack.Screen
                  name="change-email"
                  options={pushedScreenOptions("Change email")}
                />
                <Stack.Screen
                  name="change-password"
                  options={pushedScreenOptions("Change password")}
                />
                {/*
                  Becoming an organization or business client, and handing an
                  organization to a new officer. Each step carries its own
                  question as the heading, so the band names the flow they are
                  in and never repeats what is under it.
                */}
                <Stack.Screen
                  name="business-apply"
                  options={pushedScreenOptions("Account application")}
                />
                <Stack.Screen
                  name="officer-handover"
                  options={pushedScreenOptions("Change of officer")}
                />
                {/* An officer's members and partnership (client#474), from Account. */}
                <Stack.Screen name="organization/members" options={pushedScreenOptions("Members")} />
                <Stack.Screen name="organization/approve/[id]" options={pushedScreenOptions("Approve request")} />
                <Stack.Screen name="organization/member/[id]" options={pushedScreenOptions("Member")} />
                <Stack.Screen name="organization/renew" options={pushedScreenOptions("Renew members")} />
                <Stack.Screen name="organization/invite" options={pushedScreenOptions("Invite")} />
                <Stack.Screen name="organization/member-list" options={pushedScreenOptions("Upload member list")} />
                <Stack.Screen name="organization/member-list-row" options={pushedScreenOptions("Member list")} />
                <Stack.Screen name="organization/waiting" options={pushedScreenOptions("Waiting to confirm")} />
                <Stack.Screen name="organization/partnership" options={pushedScreenOptions("Partnership")} />
                <Stack.Screen name="organization/events" options={pushedScreenOptions("Events")} />
                <Stack.Screen name="organization/event/[id]" options={pushedScreenOptions("Event")} />
                <Stack.Screen name="organization/event-edit" options={pushedScreenOptions("Event orders")} />
                <Stack.Screen
                  name="statement-period"
                  options={pushedScreenOptions("Statement period")}
                />
                {/*
                  A bug report, sent to Operations as a chat message. The band
                  names the task; the form opens straight on what happened.
                */}
                <Stack.Screen
                  name="report-problem"
                  options={pushedScreenOptions("Report a problem")}
                />
              </Stack.Protected>
              <Stack.Protected guard={isSignedIn && legalClear && preview}>
                <Stack.Screen name="scan" options={{ headerShown: false }} />
              </Stack.Protected>
            </Stack>
            {/*
              Each overlay below sits outside every route's error boundary, so
              each has its own: one that throws is hidden, not the whole app.
            */}
            <OverlayErrorBoundary name="receipt-ocr">
              <ReceiptOcrHost />
            </OverlayErrorBoundary>
            {/* Held back until the intro has finished, so it never lands under it. */}
            <OverlayErrorBoundary name="app-update">
              <AppUpdateSheet ready={!introPlaying && fontsReady} />
            </OverlayErrorBoundary>
            {/* Waits behind the update prompt too; it checks that itself. */}
            <OverlayErrorBoundary name="push-explainer">
              <PushExplainerSheet ready={!introPlaying && fontsReady} />
            </OverlayErrorBoundary>
            {/* The Founding 30 / Friend Pass claim: after both prompts above, ahead of the tour. */}
            {accountReadsReady ? (
              <OverlayErrorBoundary name="promotion-claim">
                <PromotionClaimSheet ready={!introPlaying && fontsReady} />
              </OverlayErrorBoundary>
            ) : null}
            {/* The first-order tour. Waits behind both prompts; it checks that itself. */}
            <OverlayErrorBoundary name="tour">
              <TourOverlay ready={!introPlaying && fontsReady} />
            </OverlayErrorBoundary>

            <OverlayErrorBoundary name="how-to-order">
              <ExpressGuideOverlay ready={!introPlaying && fontsReady} />
            </OverlayErrorBoundary>
            {/* "What stopped you from ordering?": last in line, behind every prompt above. */}
            <OverlayErrorBoundary name="checkout-exit">
              <CheckoutExitQuestion ready={!introPlaying && fontsReady} />
            </OverlayErrorBoundary>
            {/* "You're a Founding Tester", once per account on this phone; it waits behind every prompt above. */}
            <OverlayErrorBoundary name="founding-tester">
              <FoundingTesterCelebration ready={!introPlaying && fontsReady} />
            </OverlayErrorBoundary>
            {/* Calls with the rider: above every screen and prompt, because a ringing call outranks them. */}
            <OverlayErrorBoundary name="call">
              <CallOverlay />
            </OverlayErrorBoundary>
            </>}
          </SessionShell>
            <StatusBar style={!minimum && scheme === "dark" ? "light" : "dark"} />
            {introReady && introPlaying ? <BrandIntro preview={preview} onDone={() => setIntroPlaying(false)} /> : null}
        </ThemeProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** The phone already has the last theme and rate. Refresh them after the
 * account gates so these reads cannot queue ahead of consent or ranking. */
function AccountBackgroundReads() {
  useAccountTheme();
  useGridgoCharges();
  return null;
}
