import * as api from "@/lib/api";
import { useShopProfiles } from "@/store/shopProfiles";
import { profileBody, profileOf } from "@/test/shopProfileFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getShopProfile: jest.fn(),
}));

beforeEach(() => {
  jest.mocked(api.getShopProfile).mockReset();
  useShopProfiles.getState().reset();
});

it("reads a shop once however often the sheet, the profile and its tabs ask", async () => {
  jest.mocked(api.getShopProfile).mockResolvedValue(profileOf());
  await Promise.all([useShopProfiles.getState().load("shop_b"), useShopProfiles.getState().load("shop_b")]);
  await useShopProfiles.getState().load("shop_b");
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
  expect(useShopProfiles.getState().entries.shop_b.status).toBe("ready");
});

it("asks a shop GRIDGO has no profile for only once (404, an older API, the switch just turned off)", async () => {
  jest.mocked(api.getShopProfile).mockResolvedValue(null);
  await useShopProfiles.getState().load("shop_b");
  await useShopProfiles.getState().load("shop_b", { retry: true });
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
  expect(useShopProfiles.getState().entries.shop_b.status).toBe("missing");
});

it("reads again only on Try again after a failure", async () => {
  jest.mocked(api.getShopProfile).mockRejectedValueOnce(new TypeError("Network request failed")).mockResolvedValue(profileOf());
  await useShopProfiles.getState().load("shop_b");
  expect(useShopProfiles.getState().entries.shop_b.status).toBe("error");
  await useShopProfiles.getState().load("shop_b");
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
  await useShopProfiles.getState().load("shop_b", { retry: true });
  expect(api.getShopProfile).toHaveBeenCalledTimes(2);
  expect(useShopProfiles.getState().entries.shop_b.status).toBe("ready");
});

it("reads again once the signed photo links are about to lapse", async () => {
  const lapsing = profileOf();
  lapsing.work.photos[0].downloadUrlExpiresAt = new Date(Date.now() + 5_000).toISOString();
  jest.mocked(api.getShopProfile).mockResolvedValue(lapsing);
  await useShopProfiles.getState().load("shop_b");
  await useShopProfiles.getState().load("shop_b");
  expect(api.getShopProfile).toHaveBeenCalledTimes(2);
});

it("keeps nothing past the visit: an answer for an earlier visit is dropped", async () => {
  let answer: (value: ReturnType<typeof profileOf>) => void = () => {};
  jest.mocked(api.getShopProfile).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const pending = useShopProfiles.getState().load("shop_b");
  useShopProfiles.getState().reset();
  answer(profileOf());
  await pending;
  expect(useShopProfiles.getState().entries).toEqual({});
});

describe("getShopProfile", () => {
  const realApi = jest.requireActual("@/lib/api") as typeof api;
  const reply = (status: number, body: unknown) =>
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

  afterEach(() => jest.restoreAllMocks());

  it("reads the profile", async () => {
    reply(200, profileBody());
    await expect(realApi.getShopProfile("shop_b")).resolves.toMatchObject({ supplierId: "shop_b" });
  });

  it("answers null for 404 (switch off or older API) and 403", async () => {
    reply(404, { error: "not_found" });
    await expect(realApi.getShopProfile("shop_b")).resolves.toBeNull();
    reply(403, { error: "forbidden" });
    await expect(realApi.getShopProfile("shop_b")).resolves.toBeNull();
  });
});
