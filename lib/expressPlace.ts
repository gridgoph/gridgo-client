/**
 * Express's default place: where the shop map and the totals are worked out
 * from before the client picks one.
 *
 * The phone's current position comes first. While the phone has not decided
 * on location access, the quiet read answers `undecided` and the flow asks at
 * the step that first needs the place. Denied, unavailable or a read that
 * timed out falls back to the saved place, as before; with none, the flow
 * keeps the plain message and the client searches or taps the map. A place
 * the client chose by hand is never replaced: the caller only fills an empty
 * place.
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
