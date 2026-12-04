// What decides whether an over-the-air update may reach an installed build.
//
// `runtimeVersion: { policy: "fingerprint" }` in app.json makes every build's
// runtime version a hash of what its native side was made from: native
// modules, config plugins, the native-facing parts of the app config. An
// update is served only to builds with the same hash, so a JavaScript change
// can never land on a build that lacks the native code it needs.
//
// The hash has to come out the same in two places: the store build that
// installs it (Gradle for the APK and Play bundle, `eas build --local` for
// the iPhone) and the job that publishes the update
// (.github/workflows/ota-update.yml). Those jobs differ in things that say
// nothing about native compatibility, and each of them would otherwise make
// every update miss every build:
//
// - the version stamps: app.config.ts writes the CI run number into
//   `version` and `android.versionCode` (ExpoConfigVersions);
// - `extra`: the bundled What's new history changes with every release, and
//   the Clerk key is only present where it is configured. Both are read by
//   JavaScript, never by native code (ExpoConfigExtraSection);
// - package.json scripts: `expo prebuild` rewrites the `android` and `ios`
//   scripts before Gradle computes the hash (PackageJsonScriptsAll).
//
// And one thing the Android build writes while it runs. Gradle computes the
// APK's and the Play bundle's runtime in the middle of the build, after it
// has compiled the Gradle plugins that ship inside node_modules. The Kotlin
// compiler keeps an empty marker in each such plugin,
// `.kotlin/sessions/kotlin-compiler-<random number>.salive`, for as long as
// the build runs, and the fingerprint hashes
// node_modules/expo-updates/expo-updates-gradle-plugin. So every Gradle build
// got a runtime of its own, and the update workflow, which computes the
// runtime on a clean checkout, could never match one. `.kotlin` is Kotlin's
// build state (session markers, error logs), never a source, so it is ignored
// wherever it appears (ignorePaths). Expo already ignores the same plugins'
// `build` and `.gradle` folders for the same reason.
// scripts/check-update-runtime.sh runs that Gradle task in CI and compares.
//
// The Firebase files stay in. A build with them carries Firebase's native
// code and one without does not, so the update job stages the same files the
// store builds read (the existing GOOGLE_SERVICES_JSON_BASE64 and
// GOOGLE_SERVICE_INFO_PLIST_BASE64 secrets). The hash reads their contents,
// not where they were written.
//
// Everything else stays in too, which is the point: a new native module, a
// config plugin, a permission or an app.json change that reaches native code
// gives a new runtime version, and the update workflow then refuses to
// publish and asks for a full build.

/** @type {import("expo/fingerprint").Config} */
module.exports = {
  sourceSkips: ["ExpoConfigVersions", "ExpoConfigExtraSection", "PackageJsonScriptsAll"],
  ignorePaths: ["**/.kotlin/**/*"],
};
