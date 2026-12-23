import AsyncStorage from "@react-native-async-storage/async-storage";
import { ClerkProvider } from "@clerk/expo";
import { act, render, waitFor } from "@testing-library/react-native";

import { useClerkApiSession } from "@/hooks/useClerkApiSession";
import { authFormOpened } from "@/lib/authFormOpen";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useSession } from "@/store/session";

// The real Clerk packages, on a phone with no connection at launch. Clerk gives
// its load up after a few seconds and never tries again by itself; the retry
// uses a method of its React wrapper, so an upgrade that drops it fails here.

const mockMe = jest.fn();
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  me: (...args: unknown[]) => mockMe(...args),
}));

const user = { object: "user", id: "user_1", email_addresses: [], phone_numbers: [], external_accounts: [], organization_memberships: [] };
const token = [{ alg: "none" }, { sid: "sess_1", sub: "user_1", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }]
  .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".") + ".sig";
const session = {
  object: "session", id: "sess_1", status: "active", user, last_active_token: { object: "token", jwt: token },
  expire_at: Date.now() + 1e9, abandon_at: Date.now() + 1e9, created_at: 1, updated_at: 1,
};
const environment = {
  object: "environment", auth_config: { object: "auth_config", id: "a", single_session_mode: true },
  display_config: { object: "display_config", id: "d", instance_environment_type: "production" },
  user_settings: { attributes: {}, social: {}, sign_in: {}, sign_up: {} }, organization_settings: {},
};
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

function Harness() {
  useClerkApiSession();
  return null;
}

const HELD = "gridgo.session.held.v1";
const network = { clerk: false, requests: 0 };
const realFetch = global.fetch;
let view: Awaited<ReturnType<typeof render>>;

/** A launch. The phone itself reports no network change at any point. */
async function launch() {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  global.fetch = (async (input: unknown) => {
    network.requests += 1;
    if (!network.clerk) throw new TypeError("Network request failed");
    const url = String(input);
    if (url.includes("/environment")) return json(environment);
    if (url.includes("/tokens")) return json({ object: "token", jwt: token });
    return json({ response: { object: "client", id: "client_1", sessions: [session], sign_in: null, sign_up: null, last_active_session_id: "sess_1", created_at: 1, updated_at: 1 } });
  }) as unknown as typeof fetch;
  const key = `pk_live_${Buffer.from("clerk.example.com$").toString("base64")}`;
  view = await render(<ClerkProvider publishableKey={key} telemetry={false}><Harness /></ClerkProvider>);
}

afterEach(() => { global.fetch = realFetch; });

// In this order: Clerk is one instance for the life of the app, and the last loads it.
it("leaves a signed-out visitor on the ordinary Welcome", async () => {
  await AsyncStorage.setItem(HELD, "0");
  await launch();
  await waitFor(() => expect(useSession.getState().clerkSyncNonce).toBeGreaterThan(0), { timeout: 12_000 });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1_000)); });
  expect(network.requests).toBeGreaterThan(0);
  expect(useSession.getState().unreachable).toBeNull();
  expect(useSession.getState().error).toBeNull();
  expect(useSession.getState().signInServiceDown).toBe(false);
  await view.unmount();
}, 30_000);

it("on the first launch after an update, offers a retry without taking Welcome away", async () => {
  await AsyncStorage.removeItem(HELD);
  await launch();
  await waitFor(() => expect(useSession.getState().signInServiceDown).toBe(true), { timeout: 12_000 });
  expect(useSession.getState().unreachable).toBeNull();
  await view.unmount();
  useSession.setState({ signInServiceDown: false });
}, 30_000);

it("does not replace a sign-in form that is already open", async () => {
  await AsyncStorage.setItem(HELD, "1");
  const close = authFormOpened();
  await launch();
  await waitFor(() => expect(useSession.getState().signInServiceDown).toBe(true), { timeout: 12_000 });
  expect(useSession.getState().unreachable).toBeNull();
  close();
  await view.unmount();
  useSession.setState({ signInServiceDown: false });
}, 30_000);

it("with both down, says so, then restores the same session by itself once both are back", async () => {
  await AsyncStorage.setItem(HELD, "1");
  mockMe.mockRejectedValue(new TypeError("Network request failed"));
  await launch();
  await waitFor(() => expect(useSession.getState().unreachable).toBe(CONNECTION_ERROR_MESSAGE), { timeout: 12_000 });
  expect(mockMe).not.toHaveBeenCalled();
  expect(useSession.getState().error).toBeNull();

  // Nobody taps and the app never leaves the front.
  network.clerk = true;
  mockMe.mockResolvedValue({ id: "u1", email: "ana@company.com", name: "Ana", role: "client", accountType: "individual" });
  await waitFor(() => expect(useSession.getState().user?.id).toBe("u1"), { timeout: 15_000 });
  expect(useSession.getState().unreachable).toBeNull();
  expect(mockMe).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem(HELD)).toBe("1");
  await view.unmount();
}, 40_000);
