import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { useClerkApiSession } from "@/hooks/useClerkApiSession";
import { ApiError, type User } from "@/lib/api";
import { invalidateClerkGridgoSync } from "@/lib/clerkGridgoSync";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useCart } from "@/store/cart";
import { useLoginFlow } from "@/store/loginFlow";
import { useSession } from "@/store/session";
import { useSignupFlow } from "@/store/signupFlow";

// A signed-in client who opens the app while GRIDGO cannot be reached.

let mockSignedIn = true;
const mockMe = jest.fn();
const mockSignOut = jest.fn(async () => undefined);
let mockGetToken: jest.Mock = jest.fn(async () => "clerk-jwt");

jest.mock("@clerk/expo", () => ({
  useAuth: () => ({ getToken: mockGetToken, isLoaded: true, isSignedIn: mockSignedIn, sessionId: mockSignedIn ? "sess_1" : null }),
  useClerk: () => ({ signOut: mockSignOut }),
}));

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  me: (...args: unknown[]) => mockMe(...args),
  activateClerkClient: jest.fn(),
  setTokenProvider: jest.fn(),
}));

const client: User = { id: "u1", email: "ana@company.com", name: "Ana", role: "client", accountType: "individual" };
const offline = () => Object.assign(new TypeError("Network request failed"));

let onAppState: (status: AppStateStatus) => void = () => undefined;
/** In steps: an update inside one `act` renders, and sets the next timer, only when it ends. */
async function wait(ms: number) {
  for (let left = ms; left > 0; left -= 1_000) {
    await act(async () => { await jest.advanceTimersByTimeAsync(Math.min(left, 1_000)); });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    onAppState = listener as (status: AppStateStatus) => void;
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
  mockSignedIn = true;
  mockMe.mockReset();
  mockSignOut.mockClear();
  mockGetToken = jest.fn(async () => "clerk-jwt");
  useLoginFlow.getState().reset();
  useSignupFlow.getState().reset();
  useSession.setState(useSession.getInitialState(), true);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("keeps a failed connection apart from a refusal and joins by itself when it returns", async () => {
  const basketReset = jest.spyOn(useCart.getState(), "reset");
  mockMe.mockRejectedValue(offline());
  await renderHook(() => useClerkApiSession());
  await wait(100);

  expect(useSession.getState().unreachable).toBe(CONNECTION_ERROR_MESSAGE);
  expect(useSession.getState().error).toBeNull();
  expect(mockMe).toHaveBeenCalledTimes(1);

  mockMe.mockResolvedValue(client);
  await wait(3_500);
  expect(useSession.getState().user?.id).toBe("u1");
  expect(useSession.getState().unreachable).toBeNull();
  expect(mockMe).toHaveBeenCalledTimes(2);
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(basketReset).not.toHaveBeenCalled();

  // Joined: the retry is over.
  await wait(120_000);
  expect(mockMe).toHaveBeenCalledTimes(2);
});

it("spaces the retries, and a new getToken from Clerk starts none (#173)", async () => {
  mockMe.mockRejectedValue(new ApiError(503, { error: "unavailable" }));
  const { rerender } = await renderHook(() => useClerkApiSession());
  await wait(100);
  expect(useSession.getState().unreachable).toEqual(expect.any(String));
  expect(mockMe).toHaveBeenCalledTimes(1);

  for (let tick = 0; tick < 20; tick += 1) {
    mockGetToken = jest.fn(async () => "clerk-jwt");
    await rerender({});
    await wait(100);
  }
  expect(mockMe).toHaveBeenCalledTimes(1);

  await wait(120_000);
  const calls = mockMe.mock.calls.length;
  expect(calls).toBeGreaterThanOrEqual(5);
  expect(calls).toBeLessThanOrEqual(10);
});

it("runs one attempt at a time, waits in the background, and joins on return", async () => {
  mockMe.mockRejectedValueOnce(offline());
  await renderHook(() => useClerkApiSession());
  await wait(100);

  // The connection hangs; returning to the app and tapping again do not stack requests.
  let answer: (user: User) => void = () => undefined;
  mockMe.mockImplementation(() => new Promise<User>((resolve) => { answer = resolve; }));
  await act(async () => { onAppState("active"); });
  await wait(100);
  expect(mockMe).toHaveBeenCalledTimes(2);
  await act(async () => { onAppState("active"); onAppState("active"); });
  await wait(15_000);
  expect(mockMe).toHaveBeenCalledTimes(2);

  // The connection comes back while that retry is still running.
  await act(async () => { answer(client); });
  await wait(100);
  expect(useSession.getState().user?.id).toBe("u1");
  expect(mockMe).toHaveBeenCalledTimes(2);
});

it("does not retry in the background, and does at once on return", async () => {
  const state = Object.getOwnPropertyDescriptor(AppState, "currentState");
  mockMe.mockRejectedValue(offline());
  await renderHook(() => useClerkApiSession());
  await wait(100);
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "background" });
  await wait(120_000);
  expect(mockMe).toHaveBeenCalledTimes(1);

  Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
  mockMe.mockResolvedValue(client);
  await act(async () => { onAppState("active"); });
  await wait(100);
  expect(useSession.getState().user?.id).toBe("u1");
  if (state) Object.defineProperty(AppState, "currentState", state);
});

it("stops for good on a refusal, also when it follows a failed connection", async () => {
  mockMe.mockRejectedValueOnce(offline()).mockResolvedValue({ ...client, role: "supplier" });
  await renderHook(() => useClerkApiSession());
  await wait(4_000);
  expect(mockMe).toHaveBeenCalledTimes(2);
  expect(useSession.getState().error).toMatch(/can’t be used in this app/);
  expect(useSession.getState().unreachable).toBeNull();
  await act(async () => { onAppState("active"); });
  await wait(120_000);
  expect(mockMe).toHaveBeenCalledTimes(2);
});

it("does not pull a client who chose another account back into this one", async () => {
  mockMe.mockRejectedValueOnce(offline()).mockResolvedValue(client);
  await renderHook(() => useClerkApiSession());
  await wait(100);
  await act(async () => { useSession.getState().chooseAnotherAccount(); });
  await act(async () => { onAppState("active"); });
  await wait(120_000);
  expect(mockMe).toHaveBeenCalledTimes(1);
  expect(useSession.getState().user).toBeNull();
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("says so when Clerk holds a session but no token comes", async () => {
  mockGetToken = jest.fn(async () => null);
  mockMe.mockResolvedValue(client);
  await renderHook(() => useClerkApiSession());
  await wait(6_000);
  expect(useSession.getState().unreachable).toBe(CONNECTION_ERROR_MESSAGE);
  expect(mockMe).not.toHaveBeenCalled();
  mockGetToken.mockResolvedValue("clerk-jwt");
  await wait(8_000);
  expect(useSession.getState().user?.id).toBe("u1");
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("clears the message when Clerk's session has ended, and joins nobody", async () => {
  mockMe.mockRejectedValue(offline());
  const { rerender } = await renderHook(() => useClerkApiSession());
  await wait(100);
  expect(useSession.getState().unreachable).not.toBeNull();
  mockSignedIn = false;
  await rerender({});
  expect(useSession.getState().unreachable).toBeNull();
  await wait(60_000);
  expect(mockMe).toHaveBeenCalledTimes(1);
});

it("remembers a held session until a real sign-out", async () => {
  const held = () => AsyncStorage.getItem("gridgo.session.held.v1");
  await act(async () => { useSession.getState().adoptClerkUser(client); });
  expect(await held()).toBe("1");
  await act(async () => { useSession.setState({ user: null, source: null, signingOut: true }); });
  expect(await held()).toBe("0");
});

it("does not leave Signing you in up when another account is chosen during a retry", async () => {
  mockMe.mockRejectedValueOnce(offline());
  await renderHook(() => useClerkApiSession());
  await wait(100);
  let answer: (user: User) => void = () => undefined;
  mockMe.mockImplementation(() => new Promise<User>((resolve) => { answer = resolve; }));
  await act(async () => { useSession.getState().requestClerkSync(); });
  await wait(100);
  expect(mockMe).toHaveBeenCalledTimes(2);

  await act(async () => { invalidateClerkGridgoSync(); useSession.getState().chooseAnotherAccount(); });
  await act(async () => { answer(client); });
  await wait(100);
  expect(useSession.getState()).toMatchObject({ user: null, sessionWait: null, ssoInFlight: false, loading: false, unreachable: null });
});

it("does not leave Signing you in up when Clerk reports signed out during a retry", async () => {
  mockMe.mockRejectedValueOnce(offline());
  const { rerender } = await renderHook(() => useClerkApiSession());
  await wait(100);
  let answer: (user: User) => void = () => undefined;
  mockMe.mockImplementation(() => new Promise<User>((resolve) => { answer = resolve; }));
  await act(async () => { useSession.getState().requestClerkSync(); });
  await wait(100);
  mockSignedIn = false;
  await rerender({});
  await act(async () => { answer(client); });
  await wait(100);
  expect(useSession.getState()).toMatchObject({ user: null, sessionWait: null, loading: false, unreachable: null });
});

it("keeps trying when the token goes missing after the first read", async () => {
  mockGetToken = jest.fn().mockResolvedValueOnce("clerk-jwt").mockResolvedValue(null);
  mockMe.mockResolvedValue(client);
  await renderHook(() => useClerkApiSession());
  await wait(1_000);
  expect(useSession.getState().error).toBeNull();
  expect(useSession.getState().unreachable).toBe(CONNECTION_ERROR_MESSAGE);
  mockGetToken.mockResolvedValue("clerk-jwt");
  await wait(4_000);
  expect(useSession.getState().user?.id).toBe("u1");
});

it("does not read a 401 to a request that lost its token as an unknown client", async () => {
  mockGetToken = jest.fn().mockResolvedValueOnce("clerk-jwt").mockResolvedValueOnce("clerk-jwt").mockResolvedValue(null);
  mockMe.mockRejectedValueOnce(new ApiError(401, { error: "unauthorized" })).mockResolvedValue(client);
  await renderHook(() => useClerkApiSession());
  await wait(1_000);
  expect(useSession.getState().pendingClerkProfile).toBe(false);
  expect(useSession.getState().unreachable).toBe(CONNECTION_ERROR_MESSAGE);
  mockGetToken.mockResolvedValue("clerk-jwt");
  await wait(4_000);
  expect(useSession.getState().user?.id).toBe("u1");
});

it("stops the old token probes once their attempt is over", async () => {
  let late: (token: string | null) => void = () => undefined;
  mockGetToken = jest.fn(() => new Promise<string | null>((resolve) => { late = resolve; }));
  await renderHook(() => useClerkApiSession());
  await wait(15_500);
  expect(useSession.getState().unreachable).toBe(CONNECTION_ERROR_MESSAGE);
  expect(mockGetToken).toHaveBeenCalledTimes(1);
  await act(async () => { late(null); });
  await wait(2_000);
  expect(mockGetToken).toHaveBeenCalledTimes(1);
});

it("does not cover a code step that a background join lost its connection under", async () => {
  let fail: (error: Error) => void = () => undefined;
  mockMe.mockImplementation(() => new Promise<User>((_resolve, reject) => { fail = reject; }));
  await renderHook(() => useClerkApiSession());
  await wait(100);
  await act(async () => { useLoginFlow.getState().enterVerification("email_code"); });
  await act(async () => { fail(offline()); });
  await wait(100);
  expect(useSession.getState()).toMatchObject({ unreachable: null, error: null, sessionWait: null, loading: false });
  expect(useLoginFlow.getState().step).toBe("verifyCode");
});
