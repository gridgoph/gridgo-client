import { Platform } from "react-native";

import { bounceToIsolatedDevWebHost, GRIDGO_DEV_WEB_HOST, isolatedDevWebHref } from "@/lib/devWebHost";

function loc(hostname: string, port = "8081") {
  return {
    protocol: "http:",
    hostname,
    port,
    pathname: "/login",
    search: "?next=1",
    hash: "#top",
  };
}

describe("isolatedDevWebHref", () => {
  it("keeps this app on its own Clerk cookie host", () => {
    expect(GRIDGO_DEV_WEB_HOST).toBe("client.localhost");
    expect(isolatedDevWebHref(loc("localhost"), GRIDGO_DEV_WEB_HOST)).toBe(
      "http://client.localhost:8081/login?next=1#top",
    );
    expect(isolatedDevWebHref(loc("127.0.0.1"), GRIDGO_DEV_WEB_HOST)).toBe(
      "http://client.localhost:8081/login?next=1#top",
    );
    expect(isolatedDevWebHref(loc("[::1]"), GRIDGO_DEV_WEB_HOST)).toBe(
      "http://client.localhost:8081/login?next=1#top",
    );
  });

  it("does not bounce an already-isolated or LAN origin", () => {
    expect(isolatedDevWebHref(loc(GRIDGO_DEV_WEB_HOST), GRIDGO_DEV_WEB_HOST)).toBeNull();
    expect(isolatedDevWebHref(loc("192.168.80.49"), GRIDGO_DEV_WEB_HOST)).toBeNull();
  });
});

// dev-supplier-signin-20261218: on a phone served from a loopback Metro, `location.replace()` threw
// NotSupportedError. Only a browser is ever sent elsewhere.
describe("bounceToIsolatedDevWebHost", () => {
  afterEach(() => jest.restoreAllMocks());

  it("never redirects on a phone, even from a loopback host", () => {
    const worker = process.env.JEST_WORKER_ID;
    delete process.env.JEST_WORKER_ID;
    const replace = jest.fn();
    const original = (global as { window?: unknown }).window;
    (global as { window?: unknown }).window = { location: { ...loc("localhost"), replace } };
    try {
      jest.replaceProperty(Platform, "OS", "android");
      expect(bounceToIsolatedDevWebHost(GRIDGO_DEV_WEB_HOST)).toBe(false);
      jest.replaceProperty(Platform, "OS", "web");
      expect(bounceToIsolatedDevWebHost(GRIDGO_DEV_WEB_HOST)).toBe(true);
      expect(replace).toHaveBeenCalledWith("http://client.localhost:8081/login?next=1#top");
    } finally {
      process.env.JEST_WORKER_ID = worker;
      (global as { window?: unknown }).window = original;
    }
  });
});
