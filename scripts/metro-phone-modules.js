// Modules the Android and iPhone bundles replace with a small stand-in.
//
// `react-dom/client` is the browser renderer. On a phone it is required once,
// by the sign-in library, and never called (lib/reactDomClientOnPhones.ts says
// why). Expo web keeps the real module: this answers only for a phone.
const STAND_INS = {
  "react-dom/client": require.resolve("../lib/reactDomClientOnPhones.ts"),
};

/** The stand-in file for a module on this platform, or null to resolve it as usual. */
function phoneStandIn(moduleName, platform) {
  if (platform !== "android" && platform !== "ios") return null;
  return STAND_INS[moduleName] ?? null;
}

module.exports = { phoneStandIn };
