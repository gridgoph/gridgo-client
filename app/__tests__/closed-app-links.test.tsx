import { act } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { store } from "expo-router/build/global-state/router-store";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Text } from "react-native";

import TabsLayout from "@/app/(tabs)/_layout";
import * as nativeIntent from "@/app/+native-intent";
import RootLayout from "@/app/_layout";
import Index from "@/app/index";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useLegalConsent } from "@/store/legalConsent";
import { useOrderResume } from "@/store/orderResume";
import { usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { usePendingJoin } from "@/store/pendingJoin";
import { usePendingPage } from "@/store/pendingPage";
import { usePriorities } from "@/store/priorities";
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

const TOKEN = "JVNs_AtGFFDw3w5Xpiq7VL_9aRIdN43OUpd1n6LiyGA";
const APP = join(__dirname, "..");
const Leaf = () => <Text>page</Text>;
const routes: Record<string, unknown> = Object.fromEntries(
  (readdirSync(APP, { recursive: true }) as string[])
    .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"))
    .map((file) => [file.replace(/\.tsx$/, ""), Leaf]),
);
Object.assign(routes, { _layout: RootLayout, index: Index, "(tabs)/_layout": TabsLayout, "+native-intent": nativeIntent });

const at = () => store.getRouteInfo().pathnameWithParams;
const pass = async () => {
  for (let step = 0; step < 4; step++) await act(async () => { jest.advanceTimersByTime(200); });
};
const launch = async (link: string) => {
  await renderRouter(routes as never, { initialUrl: link });
  await pass();
};
const signIn = async (id = "u1") => {
  await act(async () => useSession.setState({
    user: { id, role: "client", accountType: "individual", displayName: "Sam", phone: "0917" } as never,
    signingOut: false, sessionWait: null, unreachable: null, otherAccount: false,
  }));
  await act(async () => useLegalConsent.setState({ userId: id, status: "clear" }));
  await pass();
};
const signOut = async () => {
  await act(async () => useSession.setState({ user: null, signingOut: true }));
  await act(async () => useSession.setState({ signingOut: false }));
  await pass();
};

beforeEach(() => {
  useSession.setState(useSession.getInitialState(), true);
  useLegalConsent.getState().reset();
  usePendingPage.getState().clear();
  usePendingGroupInvite.getState().clear();
  usePendingJoin.getState().clear();
  useOrderResume.getState().reset();
  useOrderResume.setState({ hydrated: true });
  setFlows({ one: true });
});

it.each([
  ["/order/ord_1"],
  ["/settings"],
  ["/order/receipt?orderId=ord_1"],
  ["/orders"],
  ["/legal"],
  [`/express/group/join/${TOKEN}`],
  [`/join/${TOKEN}`],
])("opens %s once the session is back, with Home behind it", async (link) => {
  await launch(link);
  expect(at()).toBe("/welcome");
  await signIn();
  expect(at()).toBe(link);
  if (link !== "/orders") {
    await act(async () => router.back());
    expect(at()).toBe("/home");
  }
  // Opened once: the next sign-in in this launch lands on Home.
  await signOut();
  await signIn();
  expect(at()).toBe("/home");
});

it("keeps the page through the page for a missing connection", async () => {
  await launch("/settings");
  await act(async () => useSession.getState().loseConnection(CONNECTION_ERROR_MESSAGE));
  await pass();
  await signIn();
  expect(at()).toBe("/settings");
});

it("keeps the page while terms wait and until onboarding is done", async () => {
  usePriorities.setState({ ranking: null });
  await launch("/order/ord_1");
  await act(async () => useSession.setState({ user: { id: "u1", role: "client", accountType: "individual", displayName: "Sam", phone: "0917" } as never }));
  await act(async () => useLegalConsent.setState({ userId: "u1", status: "blocked" }));
  await pass();
  expect(at()).toBe("/legal/review");
  await act(async () => useLegalConsent.setState({ status: "clear" }));
  await pass();
  expect(at()).toBe("/onboarding?returnTo=home");
  await act(async () => usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"] }));
  await act(async () => router.replace("/(tabs)/home"));
  await pass();
  expect(at()).toBe("/order/ord_1");
});

it("never opens the page for the next account", async () => {
  usePriorities.setState({ ranking: null });
  await launch("/order/ord_1");
  await signIn("u1");
  await signOut();
  usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"] });
  await signIn("u2");
  expect(at()).toBe("/home");
});

it("leaves a saved order closed when the link opened another page", async () => {
  useOrderResume.setState({ owner: "u1", place: { request: "ofr_1" } });
  await launch("/settings");
  await signIn();
  expect(at()).toBe("/settings");
  expect(useOrderResume.getState().place).toEqual({ request: "ofr_1" });
});

it.each([["/nonsense/page"], ["/legal/v1"]])("leaves %s as it was", async (link) => {
  await launch(link);
  expect(at()).toBe(link);
  await signIn();
  expect(at()).toBe(link);
});

it("starts on Home without a link", async () => {
  await launch("/");
  await signIn();
  expect(at()).toBe("/home");
});
