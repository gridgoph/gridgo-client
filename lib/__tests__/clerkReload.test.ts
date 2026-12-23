import { getClerkInstance } from "@clerk/expo";

import { boundClerkLoad, CLERK_LOAD_DEADLINE_MS } from "@/lib/clerkReload";

// The real package: a request lost on the wire never settles by itself.
it("ends a load that never answers, once, so the next one can start", async () => {
  jest.useFakeTimers();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  const realFetch = global.fetch;
  let requests = 0;
  global.fetch = ((_url: unknown, init: RequestInit) => {
    requests += 1;
    return new Promise((_resolve, reject) => {
      const abort = () => reject(new Error("Aborted"));
      if (init.signal?.aborted) abort();
      else init.signal?.addEventListener("abort", abort);
    });
  }) as unknown as typeof fetch;
  const key = `pk_live_${Buffer.from("clerk.example.com$").toString("base64")}`;
  const clerk = getClerkInstance({ publishableKey: key });
  boundClerkLoad(clerk);
  boundClerkLoad(clerk);
  const options = { standardBrowser: false, telemetry: false } as never;

  for (const attempt of [1, 2]) {
    const ended = jest.fn();
    void clerk.load(options).catch(ended);
    await jest.advanceTimersByTimeAsync(CLERK_LOAD_DEADLINE_MS - 1_000);
    expect(ended).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(2_000);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(clerk.status).toBe("error");
    expect(requests).toBe(attempt * 2);
  }
  global.fetch = realFetch;
  jest.useRealTimers();
});
