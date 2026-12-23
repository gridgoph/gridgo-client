import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * plugins/withIosSceneSupport.js: an app built with Xcode 27 does not open on
 * iOS 27 without UIKit scenes. This runs the plugin's mods on the start-up
 * code Expo's SDK 57 template ships, with the line Firebase puts into it.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withIosSceneSupport = require("../plugins/withIosSceneSupport") as (config: object) => {
  mods: { ios: Record<string, (config: object) => Promise<{ modResults: unknown }>> };
};
const root = join(__dirname, "..");

const appDelegate = `class AppDelegate: ExpoAppDelegate {
    reactNativeFactory = factory

#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
FirebaseApp.configure()
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif
`;

const plugged = () =>
  withIosSceneSupport({ name: "GRIDGO", slug: "gridgo-client", sdkVersion: "57.0.0", _internal: { projectRoot: root } });

/** Runs one iOS mod on the given file contents. */
async function run(mod: string, modResults: unknown) {
  const config = plugged();
  const result = await config.mods.ios[mod]({
    ...config,
    modResults,
    modRequest: { projectRoot: root, platform: "ios", nextMod: async (next: object) => next },
  });
  return result.modResults;
}

describe("withIosSceneSupport", () => {
  it("lets the scene start React Native, and keeps Firebase's start-up line", async () => {
    const { contents } = (await run("appDelegate", { language: "swift", contents: appDelegate })) as { contents: string };
    expect(contents).toContain("ExpoAppDelegate, ExpoReactNativeFactoryProvider {");
    expect(contents).toContain("FirebaseApp.configure()");
    expect(contents).not.toContain("startReactNative");
    expect(contents).not.toContain("UIWindow(");
  });

  it("names Expo's scene delegate in Info.plist, one window only", async () => {
    expect(await run("infoPlist", {})).toMatchObject({
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [{ UISceneDelegateClassName: "EXExpoAppSceneDelegate" }],
        },
      },
    });
  });

  it("is part of the app config", () => {
    expect(readFileSync(join(root, "app.config.ts"), "utf8")).toContain('"./plugins/withIosSceneSupport"');
  });
});
