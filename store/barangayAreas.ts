import Constants from "expo-constants";
import { create } from "zustand";

import { searchNominatim } from "@/lib/geocode";
import type { GeoPoint } from "@/lib/tracking";

/**
 * Where a barangay is, for the dashed circle a home printer gets on the
 * Express map (gridgo-client#478, 1A336F51). GRIDGO sends a home printer with
 * its barangay's name and no location, so the circle is placed from that
 * public name alone, through the app's one geocoder (OpenStreetMap
 * Nominatim, queued at one request a second). Never from a home.
 *
 * Each name is asked once per launch. A name the geocoder cannot place is kept
 * as null and simply not drawn; a lookup that failed (offline, rate limited)
 * is forgotten, so the next time the map draws it is asked again.
 */
type BarangayAreas = {
  centres: Record<string, GeoPoint | null>;
  locate: (names: string[]) => void;
};

const asked = new Set<string>();

function appVersion(): string {
  return Constants.expoConfig?.version ?? "1.0.0";
}

/** "Brgy. Sample Heights" → "Sample Heights, Davao City". */
export function barangayQuery(name: string): string {
  return `${name.replace(/^(brgy\.?|barangay)\s+/i, "").trim()}, Davao City`;
}

export const useBarangayAreas = create<BarangayAreas>((set, get) => ({
  centres: {},
  locate: (names) => {
    for (const name of names) {
      if (asked.has(name)) continue;
      asked.add(name);
      void searchNominatim(barangayQuery(name), appVersion())
        .then((result) => {
          if (result.status === "failed" || result.status === "superseded") {
            asked.delete(name);
            return;
          }
          const point = result.status === "ok" ? (result.suggestions[0]?.point ?? null) : null;
          set({ centres: { ...get().centres, [name]: point } });
        })
        .catch(() => asked.delete(name));
    }
  },
}));

/** Tests only: forget what was asked. */
export function resetBarangayAreas(centres: Record<string, GeoPoint | null> = {}) {
  asked.clear();
  for (const name of Object.keys(centres)) asked.add(name);
  useBarangayAreas.setState({ centres });
}
