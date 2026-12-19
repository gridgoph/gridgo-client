import { existsSync } from "node:fs";

/**
 * The phone bundles leave the browser renderer out
 * (`scripts/metro-phone-modules.js`). The website must keep it, and nothing
 * else may be swapped by accident.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports -- a build script, CommonJS on purpose
const { phoneStandIn } = require("../scripts/metro-phone-modules.js") as {
  phoneStandIn: (moduleName: string, platform: string | null) => string | null;
};

describe("modules a phone bundle replaces", () => {
  it("swaps the browser renderer on Android and iPhone for a file that exists", () => {
    for (const platform of ["android", "ios"]) {
      const file = phoneStandIn("react-dom/client", platform);
      expect(file).toMatch(/lib\/reactDomClientOnPhones\.ts$/);
      expect(existsSync(file as string)).toBe(true);
    }
  });

  it("keeps the real renderer on the website", () => {
    expect(phoneStandIn("react-dom/client", "web")).toBeNull();
    expect(phoneStandIn("react-dom/client", null)).toBeNull();
  });

  it("leaves every other module alone", () => {
    for (const name of ["react-dom", "react", "react-dom/server", "react-native", "@clerk/expo"]) {
      expect(phoneStandIn(name, "android")).toBeNull();
      expect(phoneStandIn(name, "ios")).toBeNull();
    }
  });

  it("refuses to render through the stand-in", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded the way the bundle does
    const standIn = require("@/lib/reactDomClientOnPhones") as { createRoot: () => never; hydrateRoot: () => never };
    expect(() => standIn.createRoot()).toThrow(/left out of the phone app/);
    expect(() => standIn.hydrateRoot()).toThrow(/left out of the phone app/);
  });
});
