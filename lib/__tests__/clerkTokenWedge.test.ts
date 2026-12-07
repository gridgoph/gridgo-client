import { listAddresses, setToken, setTokenProvider } from "@/lib/api";
import { CLERK_TOKEN_STALL_MS, clerkTokenProvider, type ClerkGetToken } from "@/lib/clerkSignIn";

/**
 * Clerk's session token cache as @clerk/clerk-js 6.29 (`clerk.native.js`)
 * runs it: a mint is cached as its *pending* promise, a cached read awaits
 * that promise, only a rejection evicts it, and `skipCache` mints again and
 * replaces the entry. Clerk's token request carries no timeout, and on
 * Android React Native's OkHttp client has none either, so one request that
 * never answers stays in the cache until the app restarts.
 */
function clerkLikeGetToken(fapi: () => Promise<string>): ClerkGetToken & { mints: () => number } {
  let entry: Promise<string> | null = null;
  let mints = 0;
  const getToken = (async (options?: { skipCache?: boolean }) => {
    if (!options?.skipCache && entry) return entry;
    mints += 1;
    const mint = fapi();
    entry = mint;
    mint.catch(() => {
      if (entry === mint) entry = null;
    });
    return mint;
  }) as ClerkGetToken & { mints: () => number };
  getToken.mints = () => mints;
  return getToken;
}

const answer = (body: unknown) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body) }) as unknown as Response;

afterEach(() => {
  jest.useRealTimers();
  setTokenProvider(null);
});

function setUp(fapi: () => Promise<string>) {
  jest.useFakeTimers();
  setToken(null);
  const getToken = clerkLikeGetToken(fapi);
  setTokenProvider(clerkTokenProvider(getToken));
  global.fetch = jest.fn(async () => answer({ addresses: [] })) as typeof fetch;
  return getToken;
}

/** The read's outcome without letting a rejection go unhandled while timers run. */
const outcome = (read: Promise<unknown>) => read.then((value) => ({ value }), (error: unknown) => ({ error }));

it("a Clerk token request that never answers does not cost the client GRIDGO until restart", async () => {
  // The first token request is lost on the wire; every later one answers.
  let calls = 0;
  const getToken = setUp(() => (++calls === 1 ? new Promise<string>(() => {}) : Promise.resolve("jwt")));

  // The read that meets the lost token request still reaches GRIDGO, after
  // CLERK_TOKEN_STALL_MS rather than failing at its 20 s deadline.
  const first = outcome(listAddresses());
  await jest.advanceTimersByTimeAsync(CLERK_TOKEN_STALL_MS);
  expect(await first).toEqual({ value: [] });

  // Every later read reaches GRIDGO at once on the token that answered.
  const again = outcome(listAddresses());
  await jest.advanceTimersByTimeAsync(0);
  expect(await again).toEqual({ value: [] });
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(getToken.mints()).toBe(2);
});

it("Try again mints again when the replacement token request is lost too", async () => {
  let calls = 0;
  const getToken = setUp(() => (++calls <= 2 ? new Promise<string>(() => {}) : Promise.resolve("jwt")));

  const first = outcome(listAddresses());
  await jest.advanceTimersByTimeAsync(20_000);
  expect(await first).toEqual({ error: expect.objectContaining({ name: "TimeoutError" }) });

  const again = outcome(listAddresses());
  await jest.advanceTimersByTimeAsync(CLERK_TOKEN_STALL_MS);
  expect(await again).toEqual({ value: [] });
  expect(getToken.mints()).toBe(3);
});

it("reads that stall together share one replacement token request", async () => {
  let calls = 0;
  const getToken = setUp(() => (++calls === 1 ? new Promise<string>(() => {}) : Promise.resolve("jwt")));

  const reads = [listAddresses(), listAddresses(), listAddresses()].map(outcome);
  await jest.advanceTimersByTimeAsync(CLERK_TOKEN_STALL_MS);
  expect(await Promise.all(reads)).toEqual([{ value: [] }, { value: [] }, { value: [] }]);
  expect(getToken.mints()).toBe(2);
});

it("leaves the working path as it was: a cached token, no mint, no wait", async () => {
  const getToken = setUp(() => Promise.resolve("jwt"));
  await expect(getToken()).resolves.toBe("jwt");
  expect(getToken.mints()).toBe(1);

  const read = outcome(listAddresses());
  await jest.advanceTimersByTimeAsync(0);
  expect(await read).toEqual({ value: [] });
  expect(getToken.mints()).toBe(1);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});
