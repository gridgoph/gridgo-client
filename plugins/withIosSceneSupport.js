/**
 * Opens the iPhone app through UIKit's scenes, which an app built with
 * Xcode 27 (the iOS 27 SDK) needs or it does not open on iOS 27.
 *
 * 1. **The switch.** Expo's own for SDK 57, `ios.enableSceneSupport` in
 *    expo-build-properties (https://github.com/expo/fyi/blob/main/ios-scene-lifecycle.md).
 * 2. **The guard.** iOS may drop the window of an app in the background and
 *    keep the app running. Expo then starts React Native a second time when
 *    the person comes back: two copies of the app in one process, the page they
 *    were on lost, and crashes (https://github.com/expo/expo/issues/55145).
 *    `AppSceneDelegate` below moves the running window to the new scene
 *    instead. The first start is still Expo's own code.
 *
 * The guard is written against one version of Expo's scene delegate, so the
 * build stops when that file changes (EXPO_SCENE_DELEGATE_SHA256).
 *
 * **When to delete.** The guard: when Expo's own scene delegate reuses the
 * running window (https://github.com/expo/expo/pull/56088 or its successor).
 * SDK 58.1.5 and 59.0.7 do not yet. The switch: with the upgrade to SDK 58,
 * whose template has scenes. When both are gone, delete this file, its line in
 * app.config.ts, its part of fingerprint.config.js and the
 * expo-build-properties dependency.
 *
 * It is a file of its own so the Android update runtime can leave it out
 * (fingerprint.config.js). Keep it to iPhone settings only.
 */
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { dirname, join } = require("node:path");
const withBuildProperties = require("expo-build-properties").default;
const { withAppDelegate, withInfoPlist } = require("expo/config-plugins");

/** expo/ios/AppDelegates/ExpoAppSceneDelegate.swift, the same in 57.0.24 to 57.0.34. */
const EXPO_SCENE_DELEGATE_SHA256 = "eb614d63c4d2c571da2a34af2666c861c99ff938bd6c93dee82e3e73a03b29bf";

const APP_DELEGATE = "class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {";

const GUARD = `
// Added by plugins/withIosSceneSupport.js, which says why and when to delete it.
@objc(AppSceneDelegate)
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

function stop(reason) {
  throw new Error(`plugins/withIosSceneSupport.js: ${reason}`);
}

/** Stops the build when Expo's scene delegate is not the one the guard was written against. */
function checkExpoSceneDelegate(projectRoot) {
  const expo = dirname(require.resolve("expo/package.json", { paths: [projectRoot] }));
  let source;
  try {
    source = readFileSync(join(expo, "ios/AppDelegates/ExpoAppSceneDelegate.swift"));
  } catch {
    stop("Expo's ExpoAppSceneDelegate.swift is not where SDK 57 has it. Read the top of this file.");
  }
  if (createHash("sha256").update(source).digest("hex") !== EXPO_SCENE_DELEGATE_SHA256) {
    stop(
      "Expo changed ExpoAppSceneDelegate.swift. If it now reuses the running window, delete the guard. " +
        "If it still starts React Native on every connection, check the guard against it and update the hash.",
    );
  }
}

const withSceneGuard = (config) => {
  config = withAppDelegate(config, (config) => {
    checkExpoSceneDelegate(config.modRequest.projectRoot);
    const { contents } = config.modResults;
    if (contents.includes("AppSceneDelegate")) stop("AppDelegate.swift already has a scene delegate. Run prebuild with --clean.");
    if (!contents.includes(APP_DELEGATE)) stop("AppDelegate.swift is not the one Expo's scene switch writes.");
    config.modResults.contents = contents + GUARD;
    return config;
  });
  return withInfoPlist(config, (config) => {
    const scenes = config.modResults.UIApplicationSceneManifest?.UISceneConfigurations?.UIWindowSceneSessionRoleApplication;
    if (scenes?.length !== 1 || scenes[0].UISceneDelegateClassName !== "EXExpoAppSceneDelegate") {
      stop("Info.plist does not name Expo's scene delegate, so the guard has nothing to replace.");
    }
    // A copy: the object belongs to expo-build-properties.
    config.modResults.UIApplicationSceneManifest = {
      ...config.modResults.UIApplicationSceneManifest,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [{ ...scenes[0], UISceneDelegateClassName: "AppSceneDelegate" }],
      },
    };
    return config;
  });
};

module.exports = (config) => {
  // Expo runs mods last to first, so the guard goes in ahead of the switch it builds on.
  const next = withBuildProperties(withSceneGuard(config), { ios: { enableSceneSupport: true } });
  // The switch reads Expo's version with require(). The fingerprint hashes
  // every module a config plugin leaves loaded, on both platforms, so that
  // read alone would give Android a new runtime.
  delete require.cache[require.resolve("expo/package.json")];
  return next;
};
