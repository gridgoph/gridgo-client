import Constants from "expo-constants";
import { create } from "zustand";

import { reverseNominatim, type DropoffSuggestion } from "@/lib/geocode";
import type { GeoPoint } from "@/lib/tracking";

/**
 * The spot a client long-pressed on Express "Who prints it?"
 * (gridgo-client#499), waiting for "Use this spot?". The pin is the truth;
 * the address only names it, read from OpenStreetMap like every other pin.
 */
export type ExpressSpot = {
  point: GeoPoint;
  /** `reading` until OpenStreetMap answers; `outside` is outside Davao City. */
  status: "reading" | "ready" | "outside";
  /** The street address under the pin, when OpenStreetMap names one. */
  address: string | null;
  /** The short name the map and the Pick up panel use for the place. */
  label: string | null;
};

type ExpressSpotState = {
  spot: ExpressSpot | null;
  press: (point: GeoPoint) => Promise<void>;
  clear: () => void;
};

/** What a spot is called once used, when OpenStreetMap names no street there. */
export const PINNED_SPOT_LABEL = "Pinned spot";

function appVersion(): string {
  return Constants.expoConfig?.version ?? "1.0.0";
}

/** "Roxas Avenue, Poblacion District, Davao City", else the street, else nothing. */
export function spotAddress(suggestion: DropoffSuggestion): string | null {
  return suggestion.completeAddress?.trim() || suggestion.line1.trim() || suggestion.label.trim() || null;
}

let pressSeq = 0;

export const useExpressSpot = create<ExpressSpotState>((set) => ({
  spot: null,
  press: async (point) => {
    const mine = ++pressSeq;
    set({ spot: { point, status: "reading", address: null, label: null } });
    // A newer press replaces this one before it spends Nominatim's one request a second.
    const result = await reverseNominatim(point, appVersion(), undefined, { isCurrent: () => mine === pressSeq });
    if (mine !== pressSeq || result.status === "superseded") return;
    if (result.status === "outside_davao") {
      set({ spot: { point, status: "outside", address: null, label: null } });
      return;
    }
    const named = result.status === "ok" ? result.suggestion : null;
    set({
      spot: {
        point,
        status: "ready",
        address: named ? spotAddress(named) : null,
        label: named ? named.label.trim() || named.line1.trim() || null : null,
      },
    });
  },
  clear: () => {
    pressSeq += 1;
    set({ spot: null });
  },
}));
