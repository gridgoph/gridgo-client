/**
 * Express's place: where the shop map and the totals are worked out from.
 *
 * Precedence, highest first — every setter follows it:
 *   1. The client's own choice in this draft, newest wins: a "Use my
 *      location" tap, a saved place picked, a pin dropped on the map, a
 *      place saved for Express, a request's own place (`setPlace`,
 *      `placeSource: "chosen"`). A tap still being read yields only to a
 *      newer client choice (`placeChoice`), a closed sheet or a new draft —
 *      never to a default landing meanwhile.
 *   2. The measured current location, as the default (`adoptDefaultPlace`
 *      with a `measured` place). It never replaces (1).
 *   3. The saved place, as the fallback when location is refused,
 *      unavailable or timed out. It never replaces (1) or (2).
 *   With none of them, the plain message stays and the client searches or
 *   taps the map; no place is invented.
 *
 * While the phone has not decided on location access, the quiet read answers
 * `undecided` and the flow asks once, at the step that first needs the place.
 * The group order (`app/express/group/new.tsx`) keeps the same order in its
 * own state: its hand-picked place over its pick-up default.
 */

import type * as api from "@/lib/api";
import { LOCATION_UNAVAILABLE, locateForDefault, type DeviceLocationResult } from "@/lib/deviceLocation";

/** The label every flow gives a place read from the phone. */
export const MY_LOCATION_LABEL = "My location";

/** `measured`: read from the phone just now, so the map may draw it as "you are here". */
export type DefaultPlaceSpot = { lat: number; lng: number; label: string; addressId: string | null; measured?: boolean };

export type DefaultPlace =
  | { kind: "here"; place: DefaultPlaceSpot }
  | { kind: "saved"; place: DefaultPlaceSpot }
  | { kind: "none"; note: string }
  | { kind: "undecided" };

/** The default saved place, else the first one. */
export function savedPlaceFrom(addresses: api.ClientAddress[]): DefaultPlaceSpot | null {
  const saved = addresses.find((row) => row.isDefault) ?? addresses[0];
  return saved ? { lat: saved.point.lat, lng: saved.point.lng, label: saved.addressLine || saved.label, addressId: saved.id } : null;
}

export type DefaultPlaceDeps = {
  locate: (ask: boolean, stillWanted: () => boolean) => Promise<DeviceLocationResult | null>;
  addresses: () => Promise<api.ClientAddress[]>;
};

/**
 * `undecided` means nothing was asked: the phone has not decided, and either
 * `ask` was off or `stillWanted` said the caller no longer needs a place.
 */
export async function resolveDefaultPlace(
  ask: boolean,
  deps: DefaultPlaceDeps,
  stillWanted: () => boolean = () => true,
): Promise<DefaultPlace> {
  const here = await deps
    .locate(ask, stillWanted)
    .catch((): DeviceLocationResult => ({ status: "unavailable", message: LOCATION_UNAVAILABLE }));
  if (here?.status === "ok") {
    return { kind: "here", place: { lat: here.point.lat, lng: here.point.lng, label: MY_LOCATION_LABEL, addressId: null, measured: true } };
  }
  if (here === null) return { kind: "undecided" };
  const saved = savedPlaceFrom(await deps.addresses().catch(() => [] as api.ClientAddress[]));
  if (saved) return { kind: "saved", place: saved };
  return { kind: "none", note: here.message };
}

/** The live dependencies: the phone, and the account's saved places. */
export function defaultPlaceDeps(addresses: () => Promise<api.ClientAddress[]>): DefaultPlaceDeps {
  return { locate: locateForDefault, addresses };
}
