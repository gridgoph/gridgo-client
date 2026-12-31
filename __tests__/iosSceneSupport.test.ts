import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * plugins/withIosSceneSupport.js: an app built with Xcode 27 does not open on
 * iOS 27 without UIKit scenes. This runs the plugin's mods on the start-up
 * code Expo's SDK 57 template ships, with the line Firebase puts into it.
 *
 * It also keeps the running app when iOS gives it a new window
 * (https://github.com/expo/expo/issues/55145). No test here can run the Swift;
 * these pin that it reaches the build, and that a changed Expo stops the build.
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

/** The whole guard, so no line of it can change unnoticed. */
const guard = `@objc(AppSceneDelegate)
class AppSceneDelegate: ExpoAppSceneDelegate {
  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    // The app delegate has no window until Expo starts React Native, and keeps it from then on.
    guard let windowScene = scene as? UIWindowScene,
      let runningWindow = (UIApplication.shared.delegate as? AppDelegate)?.window else {
      super.scene(scene, willConnectTo: session, options: connectionOptions)
      return
    }
    window = runningWindow
    runningWindow.windowScene = windowScene
    runningWindow.makeKeyAndVisible()

    // What opened the app goes to the running JavaScript, as if its window had never been away.
    self.scene(scene, openURLContexts: connectionOptions.urlContexts)
    connectionOptions.userActivities.forEach { self.scene(scene, continue: $0) }
    if let shortcutItem = connectionOptions.shortcutItem {
      self.windowScene(windowScene, performActionFor: shortcutItem) { _ in }
    }
  }
}
`;

const plugged = (projectRoot: string) =>
  withIosSceneSupport({ name: "GRIDGO", slug: "gridgo-client", sdkVersion: "57.0.0", _internal: { projectRoot } });

/** Runs one iOS mod on the given file contents. */
async function run(mod: string, modResults: unknown, projectRoot = root) {
  const config = plugged(projectRoot);
  const result = await config.mods.ios[mod]({
    ...config,
    modResults,
    modRequest: { projectRoot, platform: "ios", nextMod: async (next: object) => next },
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

  it("names the guarded scene delegate in Info.plist, one window only", async () => {
    expect(await run("infoPlist", {})).toMatchObject({
      UIApplicationSceneManifest: {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [{ UISceneDelegateClassName: "AppSceneDelegate" }],
        },
      },
    });
  });

  it("moves the running window to a new scene instead of starting React Native again", async () => {
    const { contents } = (await run("appDelegate", { language: "swift", contents: appDelegate })) as { contents: string };
    // Changed it on purpose? Prove the reconnect on an iOS simulator again first: Jest cannot run it.
    expect(contents.slice(contents.indexOf("@objc(AppSceneDelegate)"))).toBe(guard);
  });

  describe("stops the build", () => {
    const expo = dirname(require.resolve("expo/package.json"));
    const swift = "ios/AppDelegates/ExpoAppSceneDelegate.swift";
    const projects: string[] = [];
    afterAll(() => projects.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

    /** A project whose Expo has this scene delegate, or none. */
    function projectWith(sceneDelegate?: string) {
      const project = mkdtempSync(join(tmpdir(), "scene-guard-"));
      projects.push(project);
      const copy = join(project, "node_modules/expo");
      mkdirSync(dirname(join(copy, swift)), { recursive: true });
      writeFileSync(join(copy, "package.json"), readFileSync(join(expo, "package.json")));
      if (sceneDelegate !== undefined) writeFileSync(join(copy, swift), sceneDelegate);
      return project;
    }
    const start = (project: string) => run("appDelegate", { language: "swift", contents: appDelegate }, project);
    const installed = readFileSync(join(expo, swift), "utf8");

    it("when Expo's scene delegate changes or moves, and not before", async () => {
      await expect(start(projectWith(installed))).resolves.toBeDefined();
      await expect(start(projectWith(installed.replace("window = nil", "window?.windowScene = nil")))).rejects.toThrow(
        /Expo changed ExpoAppSceneDelegate\.swift/,
      );
      await expect(start(projectWith())).rejects.toThrow(/not where SDK 57 has it/);
    });

    it("when AppDelegate.swift already has a scene delegate", async () => {
      await expect(
        run("appDelegate", { language: "swift", contents: `${appDelegate}class AppSceneDelegate {}` }),
      ).rejects.toThrow(/already has a scene delegate/);
    });
  });

  it("leaves Android's update runtime alone", () => {
    // The fingerprint hashes every module a plugin leaves loaded, on both platforms.
    // Asked in plain Node, because Jest keeps its own list of loaded modules.
    const script = `
      require("./plugins/withIosSceneSupport")({ name: "GRIDGO", slug: "gridgo-client", sdkVersion: "57.0.0", _internal: { projectRoot: process.cwd() } });
      console.log(require.resolve("expo/package.json") in require.cache);
    `;
    expect(execFileSync(process.execPath, ["-e", script], { cwd: root, encoding: "utf8" }).trim()).toBe("false");
  });

  it("is part of the app config", () => {
    expect(readFileSync(join(root, "app.config.ts"), "utf8")).toContain('"./plugins/withIosSceneSupport"');
  });
});
