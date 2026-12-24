import { act } from "@testing-library/react-native";
import { router } from "expo-router";

import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useLegalConsent } from "@/store/legalConsent";
import { useOrderResume } from "@/store/orderResume";
import { usePlatformSettings } from "@/store/platformSettings";
import { usePriorities } from "@/store/priorities";
import { useSession } from "@/store/session";
import { setFlows } from "@/test/flowSwitches";
import { at, launch, pass, reset, signIn, signOut } from "@/test/closedAppLinks";

const TOKEN = "JVNs_AtGFFDw3w5Xpiq7VL_9aRIdN43OUpd1n6LiyGA";

// The first launch loads the whole route tree, which a busy machine does slowly.
jest.setTimeout(20_000);
beforeEach(reset);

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
  await act(async () => router.back());
  await pass();
  expect(at()).toBe("/home");
});

it("keeps it closed on the way back too, when GRIDGO's settings come late", async () => {
  useOrderResume.setState({ owner: "u1", place: { request: "ofr_1" } });
  usePlatformSettings.setState({ settings: null });
  await launch("/settings");
  await signIn();
  await act(async () => router.back());
  await act(async () => setFlows({ one: true }));
  await pass();
  expect(at()).toBe("/home");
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
