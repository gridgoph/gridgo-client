import { useDesignPreview } from "@/store/designPreview";
import { readdirSync } from "node:fs";
import { join } from "node:path";

import { redirectSystemPath } from "@/app/+native-intent";
import { useOrderResume } from "@/store/orderResume";
import { usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { usePendingJoin } from "@/store/pendingJoin";
import { LINKED_PAGES, pageInPath, usePendingPage } from "@/store/pendingPage";
import { useSession } from "@/store/session";

const TOKEN = "JVNs_AtGFFDw3w5Xpiq7VL_9aRIdN43OUpd1n6LiyGA";

beforeEach(() => {
  useSession.setState(useSession.getInitialState(), true);
  usePendingPage.getState().clear();
  usePendingGroupInvite.getState().clear();
  usePendingJoin.getState().clear();
  useOrderResume.getState().reset();
});

it.each([
  ["gridgoclient://order/ord_1", "/order/ord_1"],
  ["gridgoclient:///settings", "/settings"],
  ["/order/receipt?orderId=ord_1", "/order/receipt?orderId=ord_1"],
  ["gridgoclient://orders", "/(tabs)/orders"],
  ["gridgoclient://(tabs)/notifications", "/(tabs)/notifications"],
  ["exp://192.168.1.5:8081/--/settings", "/settings"],
  ["gridgoclient://legal", "/legal"],
])("finds the page in %s", (link, page) => expect(pageInPath(link)).toBe(page));

it.each([
  "", "/", "gridgoclient://", "gridgoclient://nonsense/page", "https://evil.example/settings", "//evil.example/settings",
  "gridgoclient://evil.example/settings", "gridgoclient://https://evil.example", "exp://192.168.1.5:8081",
  "javascript:alert(1)", "gridgoclient://settings.evil.example", "/welcome", "/(auth)/login", "/onboarding",
  "/complete-profile", "/sso-callback?code=1", "/legal/review", "/legal/v1", "/design-system", "/home",
])("holds nothing for %s", (link) => expect(pageInPath(link)).toBeNull());

it("holds a link in one place only, and leaves the path alone", () => {
  for (const path of [`/express/group/join/${TOKEN}`, `/join/${TOKEN}`, "/services?one=1&requestId=ofr_1"]) {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
    expect(usePendingPage.getState().path).toBeNull();
  }
  expect(redirectSystemPath({ path: "gridgoclient://settings", initial: true })).toBe("gridgoclient://settings");
  expect(usePendingPage.getState().take()).toBe("/settings");
  expect(usePendingPage.getState().take()).toBeNull();
});

it("holds nothing for someone signed in: the link opens the page itself", () => {
  useSession.setState({ user: { id: "u1" } as never });
  redirectSystemPath({ path: "/settings", initial: false });
  expect(usePendingPage.getState().path).toBeNull();
});

it.each([
  ["signs out", () => useSession.setState({ user: null, signingOut: true })],
  ["loses the session", () => useSession.setState({ user: null })],
  ["is swapped for another", () => useSession.setState({ user: { id: "u2" } as never })],
])("forgets the page when the account %s", (_how, leave) => {
  usePendingPage.getState().hold("/order/ord_1");
  useSession.setState({ user: { id: "u1" } as never });
  expect(usePendingPage.getState().path).toBe("/order/ord_1");
  leave();
  expect(usePendingPage.getState().path).toBeNull();
});

it("forgets the page when the client leaves the connection page for another account", () => {
  usePendingPage.getState().hold("/order/ord_1");
  useSession.getState().loseConnection("No connection");
  expect(usePendingPage.getState().path).toBe("/order/ord_1");
  useSession.getState().chooseAnotherAccount();
  expect(usePendingPage.getState().path).toBeNull();
});

it("knows every page of the app", () => {
  // Signed-out pages, pages that open by themselves, and Home, where a launch lands anyway.
  const never = ["index", "onboarding", "complete-profile", "sso-callback", "design-system", "home", "new-request"];
  const app = join(__dirname, "../../app");
  const names = [app, join(app, "(tabs)")].flatMap((dir) => readdirSync(dir))
    .filter((name) => !/^[(+_]/.test(name)).map((name) => name.replace(/\.tsx$/, ""));
  expect([...new Set(names)].sort()).toEqual([...LINKED_PAGES, ...never].sort());
});

it("keeps a cold shop link for sign-in and refuses it on an ordinary signed-in client", () => {
  const path = "https://gridgo.talasora.com/s/AB-1234";
  expect(redirectSystemPath({ path, initial: true })).toBe("/");
  expect(usePendingPage.getState().take()).toBe("/scan?code=AB-1234");
  useSession.setState({ user: { id: "one", name: "", email: "", role: "client" } });
  useDesignPreview.setState({ checking: false });
  expect(redirectSystemPath({ path, initial: false })).toBeNull();
  expect(usePendingPage.getState().path).toBeNull();
  useDesignPreview.setState({ enabled: true });
  expect(redirectSystemPath({ path, initial: false })).toBe("/scan?code=AB-1234");
  useSession.setState({ user: null });
  expect(useDesignPreview.getState().enabled).toBe(false);
});
