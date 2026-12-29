import { resolveShopCode, setToken } from "@/lib/api";

jest.mock("expo-constants", () => ({ executionEnvironment: "standalone" }));
jest.mock("expo-application", () => ({ nativeBuildVersion: "42", nativeApplicationVersion: "1.0.0" }));

it.each([true, false])("never sends a shop sign to the public audience without a token (scan=%s)", async scan => {
  const fetch = jest.spyOn(global, "fetch").mockRejectedValue(new Error("unexpected request"));
  setToken(null);
  try {
    await expect(resolveShopCode("AB-1234", scan)).rejects.toMatchObject({ status: 401 });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});

it("sends the installed native build, role and authenticated scan only once", async () => {
  const fetch = jest.spyOn(global, "fetch").mockImplementation(async () =>
    new Response(JSON.stringify({ status: "unavailable", code: "AB-1234", nearest: null })));
  setToken("tok_test");
  try {
    await resolveShopCode("AB-1234", true);
    await resolveShopCode("AB-1234", false);
    expect(fetch.mock.calls.map(([url, init]) => [new URL(String(url)).pathname, init?.method ?? "GET"])).toEqual([
      ["/shop-codes/AB-1234/scan", "POST"], ["/shop-codes/AB-1234", "GET"],
    ]);
    for (const [, init] of fetch.mock.calls) {
      expect(init?.headers).toMatchObject({
        Authorization: "Bearer tok_test", "X-GRIDGO-Role": "client", "X-GRIDGO-App": "client-ios/1.0.0+42",
      });
    }
  } finally {
    setToken(null);
    fetch.mockRestore();
  }
});
