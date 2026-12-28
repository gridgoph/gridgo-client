import { act } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { store } from "expo-router/build/global-state/router-store";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Text } from "react-native";

import TabsLayout from "@/app/(tabs)/_layout";
import * as nativeIntent from "@/app/+native-intent";
import RootLayout from "@/app/_layout";
import Index from "@/app/index";
import { useLegalConsent } from "@/store/legalConsent";
import { useOrderResume } from "@/store/orderResume";
import { usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { usePendingJoin } from "@/store/pendingJoin";
import { usePendingPage } from "@/store/pendingPage";
import { useSession } from "@/store/session";
import { setFlows } from "@/test/flowSwitches";

// A link that opens the closed app, through the real router, root layout, tab
// shell and `+native-intent`. Every launch starts with nobody signed in.
jest.mock("@/global.css", () => ({}));
jest.mock("@clerk/expo", () => ({
  getClerkInstance: () => null,
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ isSignedIn: true }),
}));
jest.mock("@clerk/expo/token-cache", () => ({ tokenCache: {} }));
jest.mock("@/lib/clerkAuth", () => ({ resolveClerkPublishableKey: () => "test" }));
jest.mock("@/lib/clerkReload", () => ({ boundClerkLoad: jest.fn() }));
jest.mock("@/hooks/useAppFonts", () => ({ useAppFonts: () => true }));
jest.mock("@/hooks/useClerkApiSession", () => ({ useClerkApiSession: jest.fn() }));
jest.mock("@/hooks/useClientPreferences", () => ({ useClientPreferences: jest.fn() }));
jest.mock("@/hooks/useLegalGate", () => ({ useLegalGate: jest.fn() }));
jest.mock("@/hooks/useLiveNotifications", () => ({ useLiveNotifications: jest.fn() }));
jest.mock("@/hooks/useSupportChatUnread", () => ({ useSupportChatUnread: jest.fn() }));
jest.mock("@/hooks/useGridgoCharges", () => ({ useGridgoCharges: jest.fn() }));
jest.mock("@/hooks/useAccountTheme", () => ({ useAccountTheme: jest.fn() }));
jest.mock("@/hooks/useUpdateNudge", () => ({ useUpdateNudge: jest.fn() }));
jest.mock("@/hooks/useAppUpdateCheck", () => ({ useAppUpdateCheck: jest.fn() }));
jest.mock("@/hooks/usePlayUpdateCheck", () => ({ usePlayUpdateCheck: jest.fn() }));
jest.mock("@/hooks/useMembershipMatches", () => ({ useMembershipMatches: jest.fn() }));
jest.mock("@/components/BrandIntro", () => ({ BrandIntro: () => null }));

const APP = join(__dirname, "../app");
const Leaf = () => <Text>page</Text>;
const routes: Record<string, unknown> = Object.fromEntries(
  (readdirSync(APP, { recursive: true }) as string[])
    .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"))
    .map((file) => [file.replace(/\.tsx$/, ""), Leaf]),
);
Object.assign(routes, { _layout: RootLayout, index: Index, "(tabs)/_layout": TabsLayout, "+native-intent": nativeIntent });

export const at = () => store.getRouteInfo().pathnameWithParams;
export const pass = async () => {
  for (let step = 0; step < 4; step++) await act(async () => { jest.advanceTimersByTime(200); });
};
export const launch = async (link: string, screens: Record<string, unknown> = {}) => {
  await renderRouter({ ...routes, ...screens } as never, { initialUrl: link });
  await pass();
};
export const signIn = async (id = "u1") => {
  await act(async () => useSession.setState({
    user: { id, role: "client", accountType: "individual", displayName: "Sam", phone: "0917" } as never,
    signingOut: false, sessionWait: null, unreachable: null, otherAccount: false,
  }));
  await act(async () => useLegalConsent.setState({ userId: id, status: "clear" }));
  await pass();
};
export const signOut = async () => {
  await act(async () => useSession.setState({ user: null, signingOut: true }));
  await act(async () => useSession.setState({ signingOut: false }));
  await pass();
};

/** A launch with nothing held, saved or signed in. */
export function reset() {
  useSession.setState(useSession.getInitialState(), true);
  useLegalConsent.getState().reset();
  usePendingPage.getState().clear();
  usePendingGroupInvite.getState().clear();
  usePendingJoin.getState().clear();
  useOrderResume.getState().reset();
  useOrderResume.setState({ hydrated: true, opener: null, tapped: false, openedBy: null });
  setFlows({ one: true });
}
