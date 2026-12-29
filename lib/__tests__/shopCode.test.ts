import { scannedCode, shopCode, shopIntent, shopReferrer } from "@/lib/shopCode";
import { takeShopInstall } from "@/lib/shopInstall";
import { defaultHandoverReaders } from "@/lib/inviteHandover";

jest.mock("@/lib/inviteHandover", () => ({
  defaultHandoverReaders: { platform: "android", installReferrer: jest.fn(async () => "shop=ab-1234") },
}));

it.each(["ab1234", "AB-1234", "aB 1234", " ab-1234 "])("normalizes %s", raw => {
  expect(shopCode(raw)).toBe("AB-1234");
});

it("reads only permanent shop signs, never a lookalike, an invite or arbitrary URL", () => {
  const host = "https://gridgo.talasora.com";
  expect(scannedCode(host + "/s/ab-1234")).toBe("AB-1234");
  expect(shopIntent(host + "/s/ab1234")).toBe("/scan?code=AB-1234");
  expect(shopIntent("gridgoclient://s/ab1234")).toBe("/scan?code=AB-1234");
  expect(shopIntent("/s/wrong")).toBe("/scan?unknown=1");
  for (const raw of ["ÅB-1234", "AB-12345", "AB  1234", "AB-１２３４", "AB/1234", "AB-12 34",
    host + ".example/s/AB-1234", host + "/s/AB-1234?token=abc", host + "/join/AB-1234",
    "http://gridgo.talasora.com/s/AB-1234", "gridgoclient://s/AB-1234"]) {
    expect(scannedCode(raw)).toBeNull();
  }
});

it("consumes a Play shop referrer once, separately from the friend code", async () => {
  expect(shopReferrer("code=AB-1234")).toBeNull();
  expect(shopReferrer("shop=AB%201234")).toBe("AB-1234");
  jest.mocked(defaultHandoverReaders.installReferrer)
    .mockRejectedValueOnce(new Error("Play is starting"))
    .mockResolvedValueOnce(null);
  expect(await takeShopInstall()).toBeNull();
  expect(await takeShopInstall()).toBeNull();
  expect(await takeShopInstall()).toBe("AB-1234");
  expect(await takeShopInstall()).toBeNull();
  expect(defaultHandoverReaders.installReferrer).toHaveBeenCalledTimes(3);
});
