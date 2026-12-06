/**
 * The phone's current position.
 *
 * A pin GRIDGO did not measure is a pin we invented, and delivery is priced
 * from it — so a denial, a missing native module, or a failed read returns
 * copy and no point.
 *
 * The system dialog is raised in two places only: a tap on **Use my
 * location**, and Express's default place (`locateForDefault` with `ask`),
 * which asks once, at the step that first needs the place, and only while
 * the phone has not decided yet — a decided "no" is never asked again. Every
 * other read is quiet: it uses the position only when access is already
 * granted. Express's default (`locateForDefault`) also keeps Android's
 * location-settings dialog shut; regular ordering's reads are unchanged.
 */

import { Platform } from "react-native";

import { LOCATION_NEEDS_REBUILD, getLocationNative } from "@/lib/nativeModules";
import type { GeoPoint } from "@/lib/tracking";

export { LOCATION_NEEDS_REBUILD };

export const LOCATION_DENIED =
  "Location is off for GRIDGO. Search for the place, or tap the map — or allow location in the phone's settings.";

export const LOCATION_UNAVAILABLE =
  "This phone cannot share a location. Search for the place, or tap the map.";

/**
 * The same refusal, for a sheet that lists saved places and has no search
 * field (Express "Find shops near"): it must not send the client looking for
 * a search box that is not there (prodqa 1206).
 */
export function placeListLocationNote(result: { status: "denied" | "unavailable"; message: string }): string {
  if (result.message === LOCATION_DENIED) return "Location is off for GRIDGO. Choose a saved place, or allow location in the phone's settings.";
  if (result.message === LOCATION_UNAVAILABLE) return "This phone cannot share a location. Choose a saved place.";
  if (result.message === LOCATION_NEEDS_REBUILD) return "Pinning your location needs a rebuilt GRIDGO app on this phone. Choose a saved place.";
  return result.message;
}

/** How long a satellite fix may take before the network's rougher one is used. */
export const PRECISE_FIX_TIMEOUT_MS = 10000;

/** Bound the network fallback too, so both reads finish within 20 seconds. */
export const FALLBACK_FIX_TIMEOUT_MS = 10000;

export type DeviceLocationResult =
  | {
      status: "ok";
      point: GeoPoint;
      /**
       * The phone's own error radius, in metres, when it reports one. Drawn
       * round the pin so a 120 m network guess is not mistaken for a door.
       */
      accuracyMeters?: number;
    }
  | { status: "denied"; message: string }
  | { status: "unavailable"; message: string };

function pointFromCoords(coords: { latitude: number; longitude: number } | undefined): GeoPoint | null {
  if (!coords) return null;
  const lat = coords.latitude;
  const lng = coords.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

type Reading = { coords?: { latitude: number; longitude: number; accuracy?: number | null } } | null;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function resultFrom(reading: Reading): DeviceLocationResult | null {
  const point = pointFromCoords(reading?.coords);
  if (!point) return null;
  const accuracy = reading?.coords?.accuracy;
  return typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0
    ? { status: "ok", point, accuracyMeters: Math.round(accuracy) }
    : { status: "ok", point };
}

/**
 * A read nobody tapped for must not open Android's "turn on location
 * accuracy" settings dialog either: Expo shows it by default whenever a
 * provider is off.
 */
function quietRead(quiet: boolean): { mayShowUserSettingsDialog?: boolean } {
  return quiet ? { mayShowUserSettingsDialog: false } : {};
}

/**
 * A satellite fix first, because delivery is priced from this pin: the
 * Balanced reading this used before is the cell/Wi-Fi guess, often 100 m
 * or more off in Davao — the next street, or the next barangay. Indoors a
 * satellite fix can take a long time, so after `PRECISE_FIX_TIMEOUT_MS`
 * the rougher reading is used and its radius says how rough it is.
 */
async function readPosition(quiet = false): Promise<DeviceLocationResult> {
  const Location = getLocationNative();
  if (!Location) {
    return { status: "unavailable", message: LOCATION_NEEDS_REBUILD };
  }
  const precise = Location.Accuracy?.Highest ?? Location.Accuracy?.High;
  const rough = Location.Accuracy?.Balanced ?? Location.Accuracy?.Low ?? 2;
  // The satellite read has already offered Android's settings dialog when a
  // provider is off: one tap opens it at most once, so the fallback is quiet.
  const offered = precise != null && !quiet;
  if (precise != null) {
    try {
      const reading = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: precise, ...quietRead(quiet) }) as Promise<Reading>,
        PRECISE_FIX_TIMEOUT_MS,
      );
      const result = resultFrom(reading);
      if (result) return result;
    } catch {
      // Fall back to the rougher reading below.
    }
  }
  try {
    const reading = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: rough, ...quietRead(quiet || offered) }) as Promise<Reading>,
      FALLBACK_FIX_TIMEOUT_MS,
    );
    return resultFrom(reading) ?? { status: "unavailable", message: LOCATION_UNAVAILABLE };
  } catch {
    return { status: "unavailable", message: LOCATION_UNAVAILABLE };
  }
}

type BrowserGeolocation = {
  getCurrentPosition: (
    ok: (position: { coords: { latitude: number; longitude: number; accuracy?: number } }) => void,
    fail: (error: { code: number }) => void,
    options: { enableHighAccuracy: boolean; timeout: number; maximumAge: number },
  ) => void;
};

function browserGeolocation(): BrowserGeolocation | null {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return null;
  return (navigator as unknown as { geolocation?: BrowserGeolocation }).geolocation ?? null;
}

/**
 * The web build asks the browser. There is no native module to rebuild
 * there, so "needs a rebuilt GRIDGO app" was the wrong thing to say. The
 * browser's own prompt is the permission ask, raised only by the tap.
 */
function readBrowserPosition(geo: BrowserGeolocation): Promise<DeviceLocationResult> {
  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (position) =>
        resolve(resultFrom({ coords: position.coords }) ?? { status: "unavailable", message: LOCATION_UNAVAILABLE }),
      (error) =>
        resolve(
          error.code === 1
            ? { status: "denied", message: LOCATION_DENIED }
            : { status: "unavailable", message: LOCATION_UNAVAILABLE },
        ),
      { enableHighAccuracy: true, timeout: PRECISE_FIX_TIMEOUT_MS, maximumAge: 0 },
    );
  });
}

async function browserGranted(): Promise<boolean> {
  try {
    const permissions = (navigator as unknown as {
      permissions?: { query: (input: { name: string }) => Promise<{ state: string }> };
    }).permissions;
    return (await permissions?.query({ name: "geolocation" }))?.state === "granted";
  } catch {
    return false;
  }
}

/**
 * Current position if — and only if — the phone has already granted it.
 * Never prompts. Used to pre-pin an empty map.
 */
export async function peekCurrentLocation(): Promise<DeviceLocationResult | null> {
  const geo = browserGeolocation();
  if (geo) return (await browserGranted()) ? readBrowserPosition(geo) : null;
  const Location = getLocationNative();
  if (!Location) return null;
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return null;
    // Regular ordering's drop-off editor: unchanged, Express reads through `locateForDefault`.
    return readPosition();
  } catch {
    return null;
  }
}

/**
 * Whether GRIDGO may read the position: decided yes, decided no, not asked
 * yet, or no way to tell (no native module, a failed read).
 */
export type LocationAccess = "granted" | "undecided" | "denied" | "unavailable";

async function browserAccess(): Promise<LocationAccess> {
  try {
    const permissions = (navigator as unknown as {
      permissions?: { query: (input: { name: string }) => Promise<{ state: string }> };
    }).permissions;
    // Without the Permissions API the browser's own prompt decides, once.
    if (!permissions) return "undecided";
    const state = (await permissions.query({ name: "geolocation" }))?.state;
    return state === "granted" ? "granted" : state === "denied" ? "denied" : "undecided";
  } catch {
    return "undecided";
  }
}

export async function locationAccess(): Promise<LocationAccess> {
  if (browserGeolocation()) return browserAccess();
  const Location = getLocationNative();
  if (!Location) return "unavailable";
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.granted) return "granted";
    return permission.status === "undetermined" ? "undecided" : "denied";
  } catch {
    return "unavailable";
  }
}

/**
 * The position a flow starts from by default (Express's place). Read when
 * access is granted; a decided "no" answers denied without a dialog. While
 * access is undecided, `ask` raises the system dialog; without `ask` the
 * answer is null — not yet — so the caller can ask at the step that needs it.
 * `stillWanted` is checked right before the dialog: a client who left the
 * step, or picked a place meanwhile, is not asked (null again). No read here
 * opens Android's location-settings dialog.
 */
export async function locateForDefault(ask: boolean, stillWanted: () => boolean = () => true): Promise<DeviceLocationResult | null> {
  // A permission ask made while this check was out (a "Use my location" tap) answers for it too.
  const askedBefore = lastAsk;
  const access = await locationAccess();
  if (access === "denied") return { status: "denied", message: LOCATION_DENIED };
  if (access === "unavailable") {
    return { status: "unavailable", message: getLocationNative() ? LOCATION_UNAVAILABLE : LOCATION_NEEDS_REBUILD };
  }
  if (access === "undecided") {
    if (lastAsk && lastAsk !== askedBefore) return readAfter(lastAsk, true);
    if (!ask || !stillWanted()) return null;
    return askThenRead(true);
  }
  const geo = browserGeolocation();
  return geo ? readBrowserPosition(geo) : readPosition(true);
}

/** Request permission (on tap) and, if granted, read the position. */
export async function requestCurrentLocation(): Promise<DeviceLocationResult> {
  return askThenRead(false);
}

/**
 * One permission request at a time on the phone. Express's automatic ask and
 * a "Use my location" tap share it: a second asker joins the request already
 * out instead of queuing a second system dialog. A tap made after that request
 * answered asks again, as a retry should.
 */
let pendingAsk: Promise<boolean> | null = null;
/** The newest request (pending or answered): an automatic check that was out while it ran takes its answer. */
let lastAsk: Promise<boolean> | null = null;

function askPermission(Location: NonNullable<ReturnType<typeof getLocationNative>>): Promise<boolean> {
  if (pendingAsk) return pendingAsk;
  const asking = Location.requestForegroundPermissionsAsync().then((permission) => Boolean(permission.granted));
  pendingAsk = asking;
  lastAsk = asking;
  const clear = () => {
    if (pendingAsk === asking) pendingAsk = null;
  };
  asking.then(clear, clear);
  return asking;
}

async function readAfter(asking: Promise<boolean>, quiet: boolean): Promise<DeviceLocationResult> {
  try {
    if (!(await asking)) return { status: "denied", message: LOCATION_DENIED };
    return readPosition(quiet);
  } catch {
    return { status: "unavailable", message: LOCATION_UNAVAILABLE };
  }
}

async function askThenRead(quiet: boolean): Promise<DeviceLocationResult> {
  const geo = browserGeolocation();
  if (geo) return readBrowserPosition(geo);
  const Location = getLocationNative();
  if (!Location) {
    return { status: "unavailable", message: LOCATION_NEEDS_REBUILD };
  }
  try {
    return readAfter(askPermission(Location), quiet);
  } catch {
    return { status: "unavailable", message: LOCATION_UNAVAILABLE };
  }
}
