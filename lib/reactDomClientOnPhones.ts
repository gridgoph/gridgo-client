/**
 * What `react-dom/client` resolves to in the Android and iPhone bundles
 * (`scripts/metro-phone-modules.js`, wired in `metro.config.js`).
 *
 * The sign-in library requires `react-dom/client` when it loads, only to hand
 * it to its own web components, which a phone never mounts. The real module
 * is the browser renderer: about half a megabyte of source that every phone
 * build carried and evaluated at launch. The website build keeps the real one.
 *
 * Nothing on a phone can render through a browser's DOM, so a call here was
 * always a mistake; it now says so instead of failing somewhere inside React.
 */
function leftOut(): never {
  throw new Error("react-dom/client is left out of the phone app. Nothing on a phone renders through the browser's DOM.");
}

export const createRoot = leftOut;
export const hydrateRoot = leftOut;
