/**
 * Opens the iPhone app through UIKit's scenes, which an app built with
 * Xcode 27 (the iOS 27 SDK) needs or it does not open on iOS 27.
 *
 * This is Expo's own switch for SDK 57, `ios.enableSceneSupport` in
 * expo-build-properties (https://github.com/expo/fyi/blob/main/ios-scene-lifecycle.md).
 * SDK 58 has scenes in its template: delete this file, its line in
 * app.config.ts, its part of fingerprint.config.js and the
 * expo-build-properties dependency with that upgrade.
 *
 * It is a file of its own so the Android update runtime can leave it out
 * (fingerprint.config.js). Keep it to iPhone settings only.
 */
const withBuildProperties = require("expo-build-properties").default;

module.exports = (config) => {
  const next = withBuildProperties(config, { ios: { enableSceneSupport: true } });
  // The switch reads Expo's version with require(). The fingerprint hashes
  // every module a config plugin leaves loaded, on both platforms, so that
  // read alone would give Android a new runtime.
  delete require.cache[require.resolve("expo/package.json")];
  return next;
};
