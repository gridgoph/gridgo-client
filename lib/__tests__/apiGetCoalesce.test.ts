import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("in-flight GET coalescing", () => {
  beforeEach(() => {
    setLiveOwner("client-a");
    api.setToken("tok_a");
    api.setTokenProvider(null);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    api.setToken(null);
    api.setTokenProvider(null);
  });

  it("shares one fetch across concurrent identical GET reads, then fetches fresh after it settles", async () => {
    let release!: (res: Response) => void;
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockResolvedValueOnce(jsonResponse({ orders: [{ id: "ord_2" }] }));

    const first = api.request<{ orders: { id: string }[] }>("/orders");
    const second = api.request<{ orders: { id: string }[] }>("/orders");

    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    release(jsonResponse({ orders: [{ id: "ord_1" }] }));
    await expect(Promise.all([first, second])).resolves.toEqual([
      { orders: [{ id: "ord_1" }] },
      { orders: [{ id: "ord_1" }] },
    ]);

    // After completion, a new call fetches fresh data instead of serving a cache.
    await expect(api.request<{ orders: { id: string }[] }>("/orders")).resolves.toEqual({
      orders: [{ id: "ord_2" }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("clears the shared slot when a read fails so the next attempt tries again", async () => {
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(jsonResponse({ error: "server_error" }, 500))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const first = api.request("/settings");
    const second = api.request("/settings");
    await expect(first).rejects.toMatchObject({ status: 500 });
    await expect(second).rejects.toMatchObject({ status: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(api.request("/settings")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("starts a fresh GET after a mutation instead of joining a pre-mutation read", async () => {
    let releaseFirst!: (res: Response) => void;
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockImplementationOnce(() => new Promise((resolve) => { releaseFirst = resolve; }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ version: 2 }));

    const beforeWrite = api.request<{ version: number }>("/me");
    await Promise.resolve();
    await api.request("/me", { method: "PATCH", body: JSON.stringify({ fullName: "Maria" }) });
    const afterWrite = api.request<{ version: number }>("/me");

    releaseFirst(jsonResponse({ version: 1 }));
    await expect(beforeWrite).resolves.toEqual({ version: 1 });
    await expect(afterWrite).resolves.toEqual({ version: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never shares an in-flight GET across an account switch", async () => {
    let releaseOld!: (res: Response) => void;
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockImplementationOnce(() => new Promise((resolve) => { releaseOld = resolve; }))
      .mockResolvedValueOnce(jsonResponse({ user: { id: "client-b" } }));

    const oldRead = api.request("/me");
    await Promise.resolve();
    setLiveOwner("client-b");
    const newRead = api.request("/me");

    releaseOld(jsonResponse({ user: { id: "client-a" } }));
    await expect(oldRead).rejects.toThrow("account changed");
    await expect(newRead).resolves.toEqual({ user: { id: "client-b" } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not coalesce auth probes or signal-bearing requests", async () => {
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValue(jsonResponse({ user: { id: "u1" } }));

    const controller = new AbortController();
    await Promise.all([
      api.request("/auth/me", {}, { ignoreUnauthorized: true }),
      api.request("/auth/me", {}, { ignoreUnauthorized: true }),
      api.request("/auth/me", { signal: controller.signal }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
