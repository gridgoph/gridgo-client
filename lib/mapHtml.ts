/**
 * Leaflet map HTML for a react-native-webview.
 *
 * OpenStreetMap raster tiles in Light, Carto dark tiles in Dark. No Google
 * Maps — the same stack `lib/mapHtml.ts` in **gridgo-rider** runs. Dark Carto
 * tiles take `EXPO_PUBLIC_CARTO_API_KEY` from gitignored env.
 *
 * Destination pins use the rider's teardrop (`PIN_PATH`, tip on the coordinate,
 * contact shadow so it stands on the street). Drop-off is the client skin:
 * white fill, charcoal stroke. Yellow stays on the route, not on this pin.
 *
 * The client watches a delivery it does not control, so this map differs from
 * the rider's in two deliberate ways: panning and zooming are the only
 * interactions, and a position the app considers out of date is drawn faded
 * with the reason spelled out in words on the card around it.
 *
 * Attribution is a licence condition — always visible.
 */

import { cartoApiKey, cartoDarkTileUrl } from "@/lib/cartoTiles";
import { FAN_ZOOM, type PinGroups } from "@/lib/pinGroups";
import type { PrinterPin } from "@/lib/printerMap";
import type { GeoPoint, LonLat } from "@/lib/tracking";

export type MapTheme = "light" | "dark";

export type MapModel = {
  theme: MapTheme;
  /** Where the job starts its journey, once there is one. */
  pickup: GeoPoint | null;
  /** Where the client is having it delivered. */
  dropoff: GeoPoint | null;
  pickupLabel: string;
  /**
   * The word written on the pickup pin itself.
   *
   * Each app names this point for whoever is reading the map — the rider is
   * going to a shop, a GRIDGO client is dealing with GRIDGO — so the pin's
   * short label is the model's rather than this file's. Defaults to "Shop", so
   * the fleet's other copies of this file behave exactly as they did.
   */
  pickupMark?: string;
  dropoffLabel: string;
  /** GeoJSON LineString coordinates [lon, lat][]. */
  routeCoordinates: LonLat[];
  /** Route stroke — the design system's actionYellow, which the map may use. */
  routeColor: string;
  rider: GeoPoint | null;
  /** Draws the rider faded, so an old pin never looks like a live one. */
  riderStale: boolean;
  /** When true, show an on-map note that routing failed. */
  routeUnavailable: boolean;
  /**
   * Let a tap on the map set the drop-off.
   *
   * Off everywhere the client is watching a delivery — the client watches, and
   * a stray tap must not look like it moved anything. On only where the client
   * is being asked where the job goes, and the tapped point is posted straight
   * back to the host as `{ type: "pin", lat, lng }`.
   */
  pickable?: boolean;
  /**
   * The phone's own error radius round a Use-my-location pin, in metres.
   * Drawn as a faint circle so a rough network fix reads as "somewhere in
   * here", not as the door. Cleared the moment the client places the pin.
   */
  accuracyMeters?: number | null;
  /**
   * Screen space covered by something drawn over the map — the delivery
   * screen's panel at the bottom, its status card at the top — so fitting the
   * view keeps every pin in the part a person can actually see.
   */
  padTop?: number;
  padBottom?: number;
  frameSinglePrinter?: boolean;
  /**
   * Where the zoom buttons and the attribution sit above the bottom edge, when
   * that differs from `padBottom` — a panel pulled up over the map leaves only
   * a strip, and the attribution (a licence condition) moves into it.
   */
  controlsBottom?: number;
  /** Hide the zoom buttons where there is no room for them. */
  hideZoom?: boolean;
  /**
   * Bumped by the host to bring the view back to the delivery after the
   * client panned or zoomed away. Until then, a newer position moves the
   * rider without yanking the map out from under their finger.
   */
  recenterKey?: number;
  /** No pulse around the live rider. */
  reduceMotion?: boolean;
  /**
   * Express "Who prints it?" (gridgo-client#468): the printers to pin round
   * the client's place (`dropoff`). A tap on one posts `{ type: "printer", id }`.
   */
  printers?: PrinterPin[];
  /**
   * Printers whose chips would overlap, as one numbered pin per zoom
   * (`lib/pinGroups.ts`). A tap on one zooms in, or fans a building out.
   */
  printerGroups?: PinGroups | null;
  /** Map controls over the top of the printer map (the locate button): a fan keeps clear of them. */
  fanInsetTop?: number;
  /** Top-right control footprint (my-location button) that a selected pin stays clear of. */
  locateInset?: { width: number; height: number } | null;
  /** A key for the printers the view frames with the client's place; refit only when this changes. */
  frame?: string[];
  /** The client's place as the blue "you are here" dot instead of the drop-off teardrop. */
  selfDot?: boolean;
  /**
   * Express "Who prints it?" (gridgo-client#499): a long press on the map
   * posts `{ type: "longpress", lat, lng }`. A press on a printer chip is a
   * tap on that printer, never a long press.
   */
  longPress?: boolean;
  /** A spot the client long-pressed and has not confirmed yet, drawn as a teardrop. */
  pending?: GeoPoint | null;
  /**
   * Express "Who prints it?" (gridgo-client#546): the read for this place has
   * not answered. Soft rings spread from the place (one still ring under
   * reduce motion) and any printers from the last read are dimmed and cannot
   * be tapped. The words are on the sheet; the rings never say it alone.
   */
  searching?: boolean;
};

const LIGHT_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

/** How close the picker comes in on a pin: individual buildings and their gates. */
export const PIN_ZOOM = 18;

/** Downtown Davao, where a map with nothing on it opens. */
const DAVAO_CENTRE = { lat: 7.0731, lng: 125.6128, zoom: 13 };

/**
 * Injected into the live Leaflet page so an external pin pans without a reload.
 * `accuracyMeters` draws the phone's error circle; omit it for a searched place.
 */
export function externalPinScript(point: GeoPoint, accuracyMeters?: number | null): string {
  const accuracy =
    typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? Math.round(accuracyMeters)
      : "null";
  return `try { setExternalPin(${Number(point.lat)}, ${Number(point.lng)}, ${accuracy}); } catch (e) {} true;`;
}

/**
 * Build the full HTML document for the WebView.
 * Leaflet is loaded from unpkg (the same connectivity bar as the OSM tiles).
 */
export function buildMapHtml(model: MapModel): string {
  // Without a configured key CARTO serves a watermarked image with HTTP 200.
  // Keep the normal street map usable and tint only the tiles, never the pins.
  const darkTiles = cartoApiKey() ? cartoDarkTileUrl() : null;
  const payload = JSON.stringify(model);
  // Escape for embedding inside a <script> as a JSON assignment.
  const safe = payload.replace(/</g, "\\u003c").replace(/>/g, "\\u003e");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <!--
    Subresource Integrity on both Leaflet files. The WebView runs third-party
    script inside the app, so a compromised or swapped CDN response would run
    with it; these hashes mean the browser refuses anything but the exact
    1.9.4 bytes. Recompute with:
      curl -s https://unpkg.com/leaflet@1.9.4/dist/leaflet.js \\
        | openssl dgst -sha384 -binary | openssl base64 -A
  -->
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    integrity="sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H"
    crossorigin="anonymous"
  />
  <script
    src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    integrity="sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH"
    crossorigin="anonymous"
  ></script>
  <style>
    html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: ${model.theme === "dark" ? "#1e1e1e" : "#f0f0f0"}; }
    /* A long press drops a pin; it must not select text or open a callout. */
    body { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
    ${darkTiles ? "" : ".dark-attr .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(1.25) saturate(.7); }"}
    body.dark-attr, body.dark-attr #map { background: #1e1e1e; }
    .leaflet-control-attribution {
      font-size: 10px !important;
      background: rgba(255,255,255,0.85) !important;
      color: #1a1a1a !important;
      max-width: 70%;
    }
    .dark-attr .leaflet-control-attribution {
      background: rgba(20,20,20,0.9) !important;
      color: #f0f0f0 !important;
    }
    .leaflet-div-icon { background: transparent; border: 0; }
    /*
      A destination is a pin, not a plate.

      Same teardrop as gridgo-rider: the tip is the coordinate, and a blurred
      contact shadow makes it stand on the street. Drop-off is paper (the
      client's door). Pickup is ink. Yellow is the route, not these pins.
    */
    .pin {
      display: flex; flex-direction: column; align-items: center;
      width: 34px;
    }
    .pin-stack { position: relative; width: 34px; height: 48px; }
    .pin-head {
      position: relative; z-index: 3;
      display: block; width: 34px; height: 48px;
      filter: drop-shadow(0 2px 3px rgba(0,0,0,0.30));
      transform-origin: 50% 94%;
    }
    .dark-attr .pin-head {
      filter: drop-shadow(0 0 1.5px rgba(255,255,255,0.45))
              drop-shadow(0 2px 4px rgba(0,0,0,0.6));
    }
    .pin-tip {
      position: absolute; z-index: 1;
      left: 50%; bottom: 1px;
      width: 16px; height: 5px; margin-left: -8px;
      border-radius: 999px;
      background: rgba(0,0,0,0.32);
      filter: blur(2px);
    }
    .dark-attr .pin-tip { background: rgba(0,0,0,0.6); }
    /*
      Picked up: the head lifts off its shadow, so the finger can see the tip
      and the street under it. Put down, it settles back onto the point.
    */
    .pin-head, .pin-tip { transition: transform 160ms ease-out, opacity 160ms ease-out; }
    .is-lifted .pin-head { transform: translateY(-14px); }
    .is-lifted .pin-tip { transform: scale(0.7); opacity: 0.6; }
    @media (prefers-reduced-motion: reduce) {
      .pin-head, .pin-tip { transition: none; }
    }
    .pin-rider {
      position: relative;
      width: 20px; height: 20px;
      display: flex; flex-direction: column; align-items: center;
    }
    .pin-rider .pin-mark {
      position: relative; z-index: 2;
      width: 20px; height: 20px; border-radius: 999px; box-sizing: border-box;
      background: #1565C0; border: 3px solid #fff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    }
    /* Live, the rider breathes; the pill above the map says "Live" in words. */
    .pin-rider .pin-halo {
      position: absolute; z-index: 1; left: 50%; top: 50%;
      width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 999px;
      background: rgba(21,101,192,0.35);
      animation: halo 2s ease-out infinite;
    }
    @keyframes halo {
      from { transform: scale(1); opacity: 0.9; }
      to { transform: scale(3.2); opacity: 0; }
    }
    .pin-rider.is-still .pin-halo { display: none; }
    .pin-rider.is-stale .pin-mark { background: #7A7A7A; opacity: 0.75; }
    .pin-rider.is-stale .pin-halo { display: none; }
    .pin-rider .pin-label { position: absolute; top: 22px; }
    /* Names a place, never an address — the street lines are on the form. */
    .pin-label {
      margin-top: 6px; padding: 3px 7px;
      font: 700 10px/1.25 system-ui, -apple-system, sans-serif;
      background: rgba(255,255,255,0.96); color: #1a1a1a;
      border: 1px solid rgba(0,0,0,0.08);
      border-radius: 7px; white-space: nowrap;
      max-width: 132px; overflow: hidden; text-overflow: ellipsis;
      box-shadow: 0 3px 8px rgba(0,0,0,0.20);
    }
    .dark-attr .pin-label {
      background: rgba(18,18,18,0.94); color: #f0f0f0;
      border-color: rgba(255,255,255,0.14);
      box-shadow: 0 3px 10px rgba(0,0,0,0.5);
    }
    /*
      Express "Who prints it?" (1A336F51): every printer is a chip that says
      what this order costs there. Green storefront = shop, orange house =
      home printer (drawn over its barangay, never its door), grey = closed,
      blue tick = verified. The tapped one turns yellow. 44px tall hit area.
    */
    .pchip {
      display: inline-flex; align-items: center; gap: 6px; height: 36px;
      padding: 3px 12px 3px 3px; box-sizing: border-box; border-radius: 999px;
      background: #ffffff; color: #1a1a1a; white-space: nowrap; cursor: pointer;
      font: 700 15px/1 system-ui, -apple-system, sans-serif;
      box-shadow: 0 2px 8px rgba(0,0,0,0.18); border: 1px solid rgba(0,0,0,0.06);
      transform: translate(-50%, -50%); position: absolute; left: 0; top: 0;
      transition: transform 160ms ease-out;
    }
    .dark-attr .pchip { background: #1E1E1E; color: #F0F0F0; border-color: rgba(255,255,255,0.08); box-shadow: 0 2px 10px rgba(0,0,0,0.6); }
    .pchip-icon {
      position: relative; width: 30px; height: 30px; border-radius: 999px; flex: none;
      display: flex; align-items: center; justify-content: center; color: #ffffff; background: #1E7F4F;
    }
    .pchip.is-home .pchip-icon { background: #E07B00; }
    .pchip.is-closed .pchip-icon { background: #A0A0A0; }
    .pchip.is-closed { color: #7A7A7A; }
    .dark-attr .pchip.is-closed { color: #9A9A9A; }
    /* A shop that cannot take this Express order (gridgo-client#498): greyed and quieter still. */
    .pchip.is-unavailable { opacity: 0.85; box-shadow: 0 1px 4px rgba(0,0,0,0.12); }
    /* Tapped, it is outlined in ink: yellow is for a printer that can be picked. */
    .pchip.is-unavailable.is-selected { opacity: 1; background: #ffffff; color: #1a1a1a; border: 2px solid #1a1a1a; transform: translate(-50%, -50%); }
    .pchip.is-unavailable.is-selected .pchip-icon { background: #A0A0A0; }
    .dark-attr .pchip.is-unavailable.is-selected { background: #1E1E1E; color: #F0F0F0; border-color: #F0F0F0; }
    /* A shop with no price yet (gridgo-api#530): smaller and quieter than a priced pin, never over it. */
    .pchip.is-ask { height: 28px; gap: 4px; padding: 2px 9px 2px 2px; font: 600 12px/1 system-ui, -apple-system, sans-serif; box-shadow: 0 1px 4px rgba(0,0,0,0.14); }
    .pchip.is-ask .pchip-icon { width: 22px; height: 22px; background: #4A4A4A; }
    .pchip.is-ask .pchip-icon svg { width: 12px; height: 12px; }
    .pchip.is-ask .pchip-tick { width: 12px; height: 12px; right: -3px; top: -3px; }
    .dark-attr .pchip.is-ask .pchip-icon { background: #808080; }
    .pchip.is-ask.is-closed .pchip-icon { background: #A0A0A0; }
    .pchip-icon svg { width: 16px; height: 16px; display: block; }
    .pchip-tick {
      position: absolute; right: -4px; top: -4px; width: 15px; height: 15px; border-radius: 999px;
      background: #2F6FED; border: 2px solid #ffffff; box-sizing: border-box;
      display: flex; align-items: center; justify-content: center;
    }
    .dark-attr .pchip-tick { border-color: #1E1E1E; }
    .pchip-tick svg { width: 8px; height: 8px; }
    .pchip-moon { width: 13px; height: 13px; flex: none; display: block; margin-left: -2px; opacity: 0.85; }
    .pchip.is-selected { background: var(--gg-highlight, #FFDE58); color: #1a1a1a; border-color: rgba(0,0,0,0.1); transform: translate(-50%, -50%) scale(1.08); }
    .pchip.is-selected .pchip-icon { background: #1a1a1a; }
    /* Tapped closed-price pin (gridgo-api#597): stays grey with a white ring, never yellow. */
    .pchip.is-closed-price.is-selected {
      background: #F0F0F0; color: #7A7A7A; border: 2px solid #ffffff;
      box-shadow: 0 0 0 1px rgba(0,0,0,0.20), 0 3px 10px rgba(0,0,0,0.28);
      transform: translate(-50%, -50%) scale(1.08);
    }
    .dark-attr .pchip.is-closed-price.is-selected {
      background: #1E1E1E; color: #9A9A9A; border: 2px solid #ffffff;
      box-shadow: 0 2px 12px rgba(0,0,0,0.70);
    }
    .pchip.is-closed-price.is-selected .pchip-icon { background: #A0A0A0; }
    .pring {
      position: absolute; left: 0; top: 0; width: 132px; height: 132px; transform: translate(-50%, -50%);
      border-radius: 999px; border: 2px dashed #E07B00; background: rgba(224,123,0,0.14); box-sizing: border-box;
      pointer-events: none;
    }
    .dark-attr .pring { background: rgba(224,123,0,0.20); }
    .parea {
      position: absolute; left: 0; top: 22px; transform: translateX(-50%);
      font: 700 12px/1.2 system-ui, -apple-system, sans-serif; color: #B35F00; white-space: nowrap;
      text-shadow: 0 0 3px #ffffff, 0 0 3px #ffffff;
    }
    .dark-attr .parea { color: #F0A040; text-shadow: 0 0 3px #000000, 0 0 3px #000000; }
    .pself { position: relative; width: 44px; height: 44px; }
    .pself-halo { position: absolute; inset: 0; border-radius: 999px; background: rgba(47,111,237,0.22); }
    .pself-dot {
      position: absolute; left: 12px; top: 12px; width: 20px; height: 20px; border-radius: 999px;
      background: #2F6FED; border: 3px solid #ffffff; box-sizing: border-box; box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    }
    @media (prefers-reduced-motion: reduce) { .pchip { transition: none; } }
    /* Looking for printers (gridgo-client#546): rings spread from the place, transform and opacity only. */
    .psearch { position: relative; width: 200px; height: 200px; pointer-events: none; }
    .psearch-ring {
      position: absolute; inset: 0; border-radius: 999px; box-sizing: border-box;
      /* Light OSM tiles swallowed a 2 px ring (UX review of #547): heavier, with a thin white halo. */
      border: 3px solid rgba(21,101,192,0.95); background: rgba(21,101,192,0.22);
      box-shadow: 0 0 0 1px rgba(255,255,255,0.8);
      transform: scale(0.12); opacity: 0;
      animation: psearch 2.4s ease-out infinite;
    }
    .psearch-ring + .psearch-ring { animation-delay: 1.2s; }
    .dark-attr .psearch-ring { border-width: 2px; border-color: rgba(66,165,245,0.9); background: rgba(66,165,245,0.18); box-shadow: none; }
    @keyframes psearch {
      0% { transform: scale(0.12); opacity: 0; }
      12% { transform: scale(0.25); opacity: 1; }
      60% { transform: scale(0.7); opacity: 0.6; }
      100% { transform: scale(1); opacity: 0; }
    }
    .psearch.is-still .psearch-ring { animation: none; transform: scale(0.6); opacity: 0.8; }
    .psearch.is-still .psearch-ring + .psearch-ring { display: none; }
    @media (prefers-reduced-motion: reduce) {
      .psearch .psearch-ring { animation: none; transform: scale(0.6); opacity: 0.8; }
      .psearch .psearch-ring + .psearch-ring { display: none; }
    }
    /*
      Shops whose chips would overlap are one chip: the count in the disc, the
      lowest total beside it ("from ₱3"). Same pill, same colours. A shop in a
      building that never comes apart fans out round its spot, a thin line
      back to the door. Hit areas reach 44px.
    */
    .pchip-count { font: 800 14px/1 system-ui, -apple-system, sans-serif; color: #ffffff; letter-spacing: -0.2px; }
    /* White on the grey and orange discs is under 4.5:1; ink is 6.6:1 and 5.8:1, in both themes. */
    .pchip.is-group.is-closed .pchip-count, .pchip.is-group.is-home .pchip-count { color: #1a1a1a; }
    /* A building holding the selected shop: the selected pill, its disc ink, the count white on it. */
    .pchip.is-group.is-selected .pchip-count { color: #ffffff; }
    .dark-attr .pchip.is-group.is-selected { color: #1a1a1a; }
    .pchip.is-group::after, .pchip.is-fanned::after { content: ''; position: absolute; left: -4px; right: -4px; top: -4px; bottom: -4px; }
    .pchip.is-ask.is-fanned::after { top: -8px; bottom: -8px; }
    .pchip-in { animation: pchip-in 180ms ease-out; }
    @keyframes pchip-in {
      from { opacity: 0; transform: translate(-50%, -50%) scale(0.8); }
      to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
    }
    .pfan { position: absolute; left: 0; top: 0; }
    .pfan-line {
      position: absolute; left: 0; top: -0.75px; height: 1.5px; transform-origin: 0 50%;
      background: rgba(26,26,26,0.6); pointer-events: none;
    }
    .dark-attr .pfan-line { background: rgba(240,240,240,0.6); }
    .pfan-dot {
      position: absolute; left: -5px; top: -5px; width: 10px; height: 10px; border-radius: 999px; box-sizing: border-box;
      background: #1a1a1a; border: 2px solid #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.3); pointer-events: none;
    }
    .dark-attr .pfan-dot { background: #F0F0F0; border-color: #000000; }
    .pfan-chip { position: absolute; left: 0; top: 0; transform: translate(var(--dx), var(--dy)); }
    .pfan.is-new .pfan-chip { animation: pfan-out 200ms ease-out; }
    .pfan.is-new .pfan-line { animation: pfan-line 200ms ease-out; }
    @keyframes pfan-out {
      from { opacity: 0; transform: translate(0, 0) scale(0.6); }
      to { opacity: 1; transform: translate(var(--dx), var(--dy)) scale(1); }
    }
    @keyframes pfan-line { from { opacity: 0; } to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
      .pchip-in, .pfan.is-new .pfan-chip, .pfan.is-new .pfan-line { animation: none; }
    }
    /* The last place's printers wait, quieter, until this place's answer replaces them. */
    .pchip, .pring, .parea { transition: transform 160ms ease-out, opacity 200ms ease-out; }
    body.is-searching .pchip, body.is-searching .pring, body.is-searching .parea { opacity: 0.4; pointer-events: none; }
    @media (prefers-reduced-motion: reduce) { .pchip, .pring, .parea { transition: none; } }
    .route-banner {
      position: absolute; top: 8px; left: 8px; right: 8px; z-index: 1000;
      padding: 6px 10px; border-radius: 8px;
      font: 600 12px/1.3 system-ui, sans-serif;
      background: rgba(255,255,255,0.95); color: #1a1a1a;
      border: 1px solid #dcdcdc;
      display: none;
    }
    .dark-attr .route-banner {
      background: rgba(20,20,20,0.95); color: #f0f0f0; border-color: #2e2e2e;
    }
    .route-banner.show { display: block; }
  </style>
</head>
<body>
  <div id="route-banner" class="route-banner" role="status">Route unavailable — straight line shown</div>
  <div id="map"></div>
  <script>
    var MODEL = ${safe};
    var map = null;
    var tileLayer = null;
    var routeLayer = null;
    var accuracyLayer = null;
    var reachLayer = null;
    var printerFrameKey = null;
    var printerFramePad = 0;
    var markers = [];
    // Printer chips by key ('p:<id>', 'g:<ids>', 'f:<id>'): a redraw (a new
    // zoom, a new answer, a tap) touches only the chips that changed.
    var printerMarkers = {};
    var printerTaps = {};
    var drawnOnce = false;
    // Leaflet adds markers only once the map has its first view.
    var mapLoaded = false;
    // A same-building group spread round its spot: { ids, lat, lng, offsets }.
    var fan = null;
    // A tap's fan waits for its own camera move to end; one group action per move.
    var pendingFan = null;
    var moving = false;
    var lastZoom = null;
    // Where the last draw put each chip, for checking what a fan would cover.
    var drawnBoxes = [];
    // Selected pin clearance: checked once per selection or panel-height change, never during a pan.
    // After a client hand-pans the map, re-check only when the selected pin itself changes.
    var clearedSelectId = null;
    var clearedSelectKey = null;
    var pendingSelectCheck = false;
    var userPannedForSelection = false;
    var userDragging = false;
    var FAN_ZOOM = ${FAN_ZOOM};
    var dragging = false;
    // The client moved the map themselves; stop fitting it until they ask.
    // Read from their input, not from Leaflet's move events: a refit fires
    // those too, and would look like the client's own pan.
    var userMoved = false;
    var recenterKey = null;

    function userMove() {
      userPannedForSelection = true;
      pendingSelectCheck = false;
      if (userMoved) return;
      userMoved = true;
      notify({ type: 'moved' });
    }

    function notify(message) {
      var text = JSON.stringify(message);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
      else if (window.parent && window.parent !== window) window.parent.postMessage(text, '*');
    }

    function fitOptions(m) {
      var top = Math.max(36 + (m.padTop || 0), m.locateInset ? m.locateInset.height + 16 : 0);
      var bottom = 36 + (m.padBottom || 0);
      // Reduced motion moves the camera in one step, never a pan (UX review of #547).
      return { paddingTopLeft: [36, top], paddingBottomRight: [36, bottom], maxZoom: 17, animate: !m.reduceMotion };
    }

    // Minimal pan [dx, dy] so a selected chip clears the map edges, the bottom
    // shop card (and attribution), and the top-right my-location button.
    // Mirrors selectedPinPanOffset in lib/mapHtml.ts.
    function computeSelectedPan(x, y, w, h, mapW, mapH, padTop, padBottom, attrH, locateInset) {
      var margin = 12;
      var hw = w / 2;
      var hh = h / 2;
      var safeLeft = margin + hw;
      var safeRight = mapW - margin - hw;
      var safeTop = padTop + margin + hh;
      var safeBottom = mapH - padBottom - attrH - margin - hh;
      var tx = x;
      var ty = y;
      if (safeLeft <= safeRight) tx = Math.min(safeRight, Math.max(safeLeft, tx));
      else tx = mapW / 2;
      if (safeTop <= safeBottom) ty = Math.min(safeBottom, Math.max(safeTop, ty));
      else ty = (padTop + Math.max(padTop, mapH - padBottom)) / 2;
      if (locateInset && locateInset.width > 0 && locateInset.height > 0) {
        var avoidLeft = mapW - locateInset.width - margin;
        var avoidBottom = locateInset.height + margin;
        if (tx + hw > avoidLeft && ty - hh < avoidBottom) {
          var downY = avoidBottom + hh;
          var leftX = avoidLeft - hw;
          var canDown = downY <= safeBottom;
          var canLeft = leftX >= safeLeft;
          if (canDown && (!canLeft || Math.abs(downY - ty) <= Math.abs(tx - leftX))) {
            ty = downY;
          } else if (canLeft) {
            tx = leftX;
          } else {
            tx = Math.max(safeLeft, leftX);
          }
        }
      }
      return [Math.round(x - tx), Math.round(y - ty)];
    }

    function ensureSelectedVisible(m) {
      var printers = m.printers || [];
      var selected = null;
      for (var i = 0; i < printers.length; i++) {
        if (printers[i].selected) { selected = printers[i]; break; }
      }
      if (!selected || m.searching) {
        clearedSelectId = null;
        clearedSelectKey = null;
        pendingSelectCheck = false;
        userPannedForSelection = false;
        return;
      }
      var selectionChanged = selected.id !== clearedSelectId;
      if (selectionChanged) {
        userPannedForSelection = false;
      } else if (userPannedForSelection) {
        pendingSelectCheck = false;
        return;
      }
      if (!mapLoaded || pendingFan) return;
      var selectKey = selected.id + '|' + (m.padBottom || 0) + '|' + (m.padTop || 0) + '|'
        + (m.locateInset ? m.locateInset.width + 'x' + m.locateInset.height : '');
      if (selectKey === clearedSelectKey) return;
      if (moving) {
        if (!userDragging && !userPannedForSelection) pendingSelectCheck = true;
        return;
      }
      var size = map.getSize();
      if (!size || size.x <= 0 || size.y <= 0) return;
      var px = null, py = null, w = 104, h = 44;
      if (fan && fan.ids.indexOf(selected.id) !== -1) {
        var def = m.printerGroups && m.printerGroups.fans ? m.printerGroups.fans[fan.key] : null;
        var k = fan.ids.indexOf(selected.id);
        var centre = map.latLngToContainerPoint([fan.lat, fan.lng]);
        var off = (def && def.offsets[k]) || [0, 0];
        var tgt = (def && def.targets[k]) || [104, 44];
        px = centre.x + off[0];
        py = centre.y + off[1];
        w = tgt[0];
        h = tgt[1];
      } else {
        for (var j = 0; j < drawnBoxes.length; j++) {
          var b = drawnBoxes[j];
          if (b.ids.indexOf(selected.id) !== -1) {
            var pt = map.latLngToContainerPoint([b.lat, b.lng]);
            px = pt.x;
            py = pt.y;
            w = Math.ceil(b.w * 1.08);
            h = Math.ceil(b.h * 1.08) + 6;
            break;
          }
        }
        if (px == null) {
          var fallback = map.latLngToContainerPoint([selected.lat, selected.lng]);
          px = fallback.x;
          py = fallback.y;
        }
      }
      var attrEl = document.querySelector('.leaflet-control-attribution');
      var attrH = attrEl && attrEl.offsetHeight ? attrEl.offsetHeight + 6 : 0;
      var delta = computeSelectedPan(px, py, w, h, size.x, size.y, m.padTop || 0, m.padBottom || 0, attrH, m.locateInset || null);
      clearedSelectId = selected.id;
      clearedSelectKey = selectKey;
      pendingSelectCheck = false;
      if ((delta[0] !== 0 || delta[1] !== 0) && typeof map.panBy === 'function') {
        map.panBy(delta, { animate: !m.reduceMotion });
      }
    }

    // The client put the pin down themselves (tap or drag): it is where they
    // said, so the phone's error circle no longer describes it.
    function placedByHand(lat, lng) {
      MODEL.dropoff = { lat: lat, lng: lng };
      MODEL.accuracyMeters = null;
      map.__ggPicked = true;
      applyModel(MODEL);
      notify({ type: 'pin', lat: lat, lng: lng });
      // Only after release. Keep the zoom level and the exact coordinates,
      // moving just enough to clear the locate button and map attribution.
      if (map.panBy && map.latLngToContainerPoint && map.getSize) {
        var size = map.getSize();
        var pt = map.latLngToContainerPoint([lat, lng]);
        var attr = document.querySelector('.leaflet-control-attribution');
        var attrH = attr && attr.offsetHeight || 0;
        var zoom = document.querySelector('.leaflet-control-zoom');
        var zoomRect = zoom && zoom.getBoundingClientRect ? zoom.getBoundingClientRect() : null;
        var bottom = zoomRect && pt.x + 17 >= zoomRect.left ? Math.max(attrH, size.y - zoomRect.top) : attrH;
        // 34 x 48 marker with tip at (17,45). The native locate button occupies the first 56px.
        var offset = computeSelectedPan(pt.x, pt.y - 21, 34, 48, size.x, size.y, 56, 0, bottom, null);
        if (offset[0] || offset[1]) map.panBy(offset, { animate: false });
      }
    }

    // A finger held still on the map (not on a chip) for LONG_PRESS_MS drops
    // a pin. Moving, a second finger, or the map moving cancels it, so a pan
    // or a pinch never drops one by accident.
    var LONG_PRESS_MS = 550;
    var press = null;
    function cancelPress() {
      if (!press) return;
      clearTimeout(press.timer);
      press = null;
    }
    function bindLongPress(surface) {
      surface.addEventListener('pointerdown', function (e) {
        cancelPress();
        if (!MODEL.longPress || e.isPrimary === false) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.leaflet-marker-icon, .leaflet-control')) return;
        var x = e.clientX, y = e.clientY;
        press = {
          x: x, y: y,
          timer: setTimeout(function () {
            press = null;
            var box = surface.getBoundingClientRect();
            var at = map.containerPointToLatLng([x - box.left, y - box.top]);
            try { if (navigator.vibrate) navigator.vibrate(15); } catch (err) {}
            notify({ type: 'longpress', lat: at.lat, lng: at.lng });
          }, LONG_PRESS_MS)
        };
      }, { passive: true });
      surface.addEventListener('pointermove', function (e) {
        if (press && Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 10) cancelPress();
      }, { passive: true });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (name) {
        surface.addEventListener(name, cancelPress, { passive: true });
      });
      surface.addEventListener('touchstart', function (e) {
        if (e.touches && e.touches.length > 1) cancelPress();
      }, { passive: true });
      surface.addEventListener('contextmenu', function (e) {
        if (MODEL.longPress) e.preventDefault();
      });
      map.on('movestart zoomstart', cancelPress);
    }

    function clearMarkers() {
      markers.forEach(function (m) { map.removeLayer(m); });
      markers = [];
    }

    function clearPrinterMarkers() {
      Object.keys(printerMarkers).forEach(function (key) { map.removeLayer(printerMarkers[key].marker); });
      printerMarkers = {};
      printerTaps = {};
    }

    function escapeHtml(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    var PIN_SKIN = {
      pickup: { cls: 'pin-pickup', fill: '#1a1a1a', stroke: '#ffffff', ink: '#ffffff', width: 2 },
      client: { cls: 'pin-client', fill: '#FFFFFF', stroke: '#1a1a1a', ink: '#1a1a1a', width: 2 }
    };

    var PIN_PATH = 'M17 45.6C17 45.6 3.2 27.9 3.2 17.6A13.8 13.8 0 1 1 30.8 17.6C30.8 27.9 17 45.6 17 45.6Z';

    function pinSkinFor(kind) {
      if (kind === 'client' || kind === 'dropoff') return 'client';
      return 'pickup';
    }

    /** A pin names a place; the street lines belong on the card below it. */
    function pinCaption(value) {
      var text = String(value == null ? '' : value).trim();
      if (!text) return '';
      var comma = text.indexOf(',');
      return comma > 0 ? text.slice(0, comma).trim() : text;
    }

    function pinHead(skin, glyph) {
      var wide = glyph.length > 1;
      // A word of four letters or more ("Shop", "GRIDGO") is set to the head's
      // inner width, or its ends are cut off by the pin's edge (prodqa 1206).
      var long = glyph.length > 3;
      var glyphHtml = glyph
        ? '<text x="17" y="17" dy="0.35em" text-anchor="middle"'
          + ' font-family="system-ui, -apple-system, sans-serif"'
          + ' font-size="' + (long ? (glyph.length > 4 ? 7.5 : 9) : wide ? 11 : 14) + '" font-weight="800"'
          + (long ? ' textLength="21" lengthAdjust="spacingAndGlyphs"' : ' letter-spacing="' + (wide ? '0.3' : '0') + '"')
          + ' fill="' + skin.ink + '">' + escapeHtml(glyph) + '</text>'
        : '';
      return '<svg class="pin-head" viewBox="0 0 34 48" xmlns="http://www.w3.org/2000/svg">'
        + '<path d="' + PIN_PATH + '" fill="' + skin.fill + '" stroke="' + skin.stroke
        + '" stroke-width="' + skin.width + '" stroke-linejoin="round"/>'
        + glyphHtml
        + '</svg>';
    }

    function pinIcon(kind, shortLabel, stale, longLabel) {
      if (kind === 'rider') {
        var cls = 'pin pin-rider' + (stale ? ' is-stale' : '') + (MODEL.reduceMotion ? ' is-still' : '');
        // An old position says so on the map itself, not only by fading.
        var known = stale ? '<div class="pin-label">Last known position</div>' : '';
        return L.divIcon({
          className: '',
          html: '<div class="' + cls + '"><div class="pin-halo"></div><div class="pin-mark"></div>' + known + '</div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10]
        });
      }

      var skin = PIN_SKIN[pinSkinFor(kind)];
      var cls = 'pin ' + skin.cls;
      var caption = pinCaption(longLabel === '' ? '' : (longLabel || shortLabel));
      var labelHtml = caption ? '<div class="pin-label">' + escapeHtml(caption) + '</div>' : '';
      return L.divIcon({
        className: '',
        html: '<div class="' + cls + '">'
          + '<div class="pin-stack">'
          + '<div class="pin-tip"></div>'
          + pinHead(skin, String(shortLabel == null ? '' : shortLabel))
          + '</div>'
          + labelHtml
          + '</div>',
        iconSize: [34, 48],
        iconAnchor: [17, 45]
      });
    }

    var STORE_GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"'
      + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M4 10 5.5 5h13L20 10M4 10v9h16v-9M4 10h16M10 19v-5h4v5"/></svg>';
    var HOME_GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"'
      + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M3 11 12 4l9 7M5 10v10h14V10M8.5 17h7v-3.5h-7z"/></svg>';
    var TICK_GLYPH = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="4"'
      + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"/></svg>';
    var MOON_GLYPH = '<svg class="pchip-moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'
      + '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

    function chipHtml(p, extra) {
      var home = p.kind === 'home';
      var cls = 'pchip' + (home ? ' is-home' : '') + (p.open ? '' : ' is-closed')
        + (p.closedPrice ? ' is-closed-price' : '')
        + (p.unavailable ? ' is-unavailable' : '') + (p.ask ? ' is-ask' : '')
        + (p.selected ? ' is-selected' : '') + (extra || '');
      return '<div class="' + cls + '"><div class="pchip-icon">' + (home ? HOME_GLYPH : STORE_GLYPH)
        + (p.verified && (p.open || p.closedPrice) ? '<div class="pchip-tick">' + TICK_GLYPH + '</div>' : '')
        + '</div>' + (p.label ? '<span>' + escapeHtml(p.label) + '</span>' : '')
        + (p.closedPrice ? MOON_GLYPH : '') + '</div>';
    }

    function printerHtml(p, extra) {
      var home = p.kind === 'home';
      return (home ? '<div class="pring"></div>' : '')
        + chipHtml(p, extra)
        + (home && p.area ? '<div class="parea">' + escapeHtml(p.area) + '</div>' : '');
    }

    function groupHtml(g, extra) {
      var cls = 'pchip is-group' + (g.home ? ' is-home' : '') + (g.closed ? ' is-closed' : '') + (extra || '');
      var count = g.members.length > 99 ? '99+' : String(g.members.length);
      return '<div class="' + cls + '"><div class="pchip-icon pchip-count">' + count + '</div>'
        + '<span>' + escapeHtml(g.label) + '</span></div>';
    }

    // A fanned-out chip: the marker stays on the spot, the chip stands at
    // (dx, dy), and a thin line runs back to a dot on the spot.
    function spreadHtml(inner, dx, dy) {
      var length = Math.sqrt(dx * dx + dy * dy);
      var angle = Math.atan2(dy, dx) * 180 / Math.PI;
      return '<div class="pfan" style="--dx:' + dx + 'px;--dy:' + dy + 'px">'
        + '<div class="pfan-line" style="width:' + length.toFixed(1) + 'px;transform:rotate(' + angle.toFixed(1) + 'deg)"></div>'
        + '<div class="pfan-dot"></div>'
        + '<div class="pfan-chip">' + inner + '</div></div>';
    }

    function drawPrinters(m, bounds) {
      // The picked chip spends the screen's yellow, the same as a route line.
      document.documentElement.style.setProperty('--gg-highlight', m.routeColor || '#FFDE58');
      (m.printers || []).forEach(function (p) {
        // The first view frames the nearest printers; the rest are a pan away.
        if (!m.frame || m.frame.indexOf(p.id) !== -1) bounds.push([p.lat, p.lng]);
      });
      drawPrinterMarkers(m);
      if (reachLayer) map.removeLayer(reachLayer);
      reachLayer = null;
    }

    // The groups for the zoom on screen. A pan never changes them: overlap
    // on screen depends on the zoom alone.
    function groupZoomNow(m) {
      var g = m.printerGroups;
      var z = map.getZoom();
      if (!g || typeof z !== 'number' || !isFinite(z)) return null;
      return Math.min(g.maxZoom, Math.max(g.lowZoom, Math.round(z)));
    }

    // Keep the chip under this key if it would be drawn the same; otherwise
    // (re)draw it. Only a chip that was not on the map before animates in.
    function placePrinter(next, key, at, html, options, onTap, words, animate) {
      var sig = html + '|' + at[0] + ',' + at[1] + '|' + options.interactive + '|' + options.zIndexOffset + '|' + options.title;
      next[key] = true;
      printerTaps[key] = onTap;
      var had = printerMarkers[key];
      if (had && had.sig === sig) return;
      if (had) map.removeLayer(had.marker);
      var fresh = animate && !had;
      var marker = L.marker(at, Object.assign({
        icon: L.divIcon({ className: '', html: fresh ? animate(html) : html, iconSize: [0, 0], iconAnchor: [0, 0] })
      }, options)).addTo(map);
      var el = marker.getElement && marker.getElement();
      if (el && words) el.setAttribute('aria-label', words);
      if (onTap) marker.on('click', function () { var tap = printerTaps[key]; if (tap) tap(); });
      printerMarkers[key] = { marker: marker, sig: sig };
    }

    function drawPrinterMarkers(m) {
      // Before the first view Leaflet only queues markers; the load redraws.
      if (!mapLoaded) return;
      var printers = m.printers || [];
      var live = !m.searching;
      var motion = drawnOnce && !m.reduceMotion;
      var next = {};
      var byId = {};
      printers.forEach(function (p, i) { byId[p.id] = i; });
      // An open fan stands only while its building is the same shops.
      var def = fan && m.printerGroups && m.printerGroups.fans ? m.printerGroups.fans[fan.key] : null;
      if (fan && !(def && def.members.length === fan.ids.length && def.members.every(function (i, k) {
        return printers[i] && printers[i].id === fan.ids[k];
      }))) fan = null;
      var inFan = {};
      if (fan) fan.ids.forEach(function (id) { inFan[id] = true; });
      var gz = groupZoomNow(m);
      var groups = gz == null ? [] : (m.printerGroups.zooms[gz] || []);
      var sizes = (m.printerGroups && m.printerGroups.sizes) || [];
      var covered = {};
      drawnBoxes = [];
      var chipIn = motion ? function (html) { return html.replace('class="pchip', 'class="pchip pchip-in'); } : null;
      groups.forEach(function (g) {
        // A fanned building is drawn by its fan; anything else near it stays its own chip.
        if (g.members.some(function (i) { return inFan[printers[i].id]; })) return;
        g.members.forEach(function (i) { covered[i] = true; });
        var ids = g.members.map(function (i) { return printers[i].id; });
        // A group of information-only pins (no place yet) is not a button.
        var tappable = live && g.tappable !== false;
        placePrinter(next, 'g:' + ids.slice().sort().join(','), [g.lat, g.lng], groupHtml(g, g.selected ? ' is-selected' : ''), {
          title: g.title,
          interactive: tappable,
          keyboard: tappable,
          zIndexOffset: g.selected ? 1000 : (g.closed ? 0 : 200)
        }, tappable ? function () { tapGroup(g, printers); } : null, g.title, chipIn);
        drawnBoxes.push({ ids: ids, lat: g.lat, lng: g.lng, w: g.width, h: g.height });
      });
      // A home printer is a dashed ring over its barangay's centre, never its door.
      printers.forEach(function (p, i) {
        if (covered[i] || inFan[p.id]) return;
        var tappable = !p.locationOnly && !m.searching;
        placePrinter(next, 'p:' + p.id, [p.lat, p.lng], printerHtml(p, ''), {
          title: p.title,
          interactive: !p.locationOnly && !m.searching,
          keyboard: !p.locationOnly && !m.searching,
          zIndexOffset: p.selected ? 1000 : (p.kind === 'home' ? -100 : (p.ask ? 50 : (p.open ? 100 : 0)))
        }, tappable ? function () { notify({ type: 'printer', id: p.id }); } : null, null, chipIn);
        var size = sizes[i] || [80, 36];
        drawnBoxes.push({ ids: [p.id], lat: p.lat, lng: p.lng, w: size[0], h: size[1] });
      });
      // The fit check a fan opens with runs on every redraw: a taller panel, a
      // smaller map or a shop arriving under it folds it. It is never moved.
      if (fan && !fanFitsHere({ ids: fan.ids, lat: fan.lat, lng: fan.lng, def: def })) {
        fan = null;
        drawPrinterMarkers(m);
        return;
      }
      if (fan) drawFan(m, printers, byId, next, motion, def);
      Object.keys(printerMarkers).forEach(function (key) {
        if (next[key]) return;
        map.removeLayer(printerMarkers[key].marker);
        delete printerMarkers[key];
        delete printerTaps[key];
      });
      drawnOnce = true;
    }

    function drawFan(m, printers, byId, next, motion, def) {
      var live = !m.searching;
      var centre = map.latLngToLayerPoint([fan.lat, fan.lng]);
      var spread = motion ? function (html) { return html.replace('class="pfan"', 'class="pfan is-new"'); } : null;
      fan.ids.forEach(function (id, k) {
        var p = printers[byId[id]];
        var own = map.latLngToLayerPoint([p.lat, p.lng]);
        var offset = def.offsets[k] || [0, 0];
        var dx = Math.round(centre.x + offset[0] - own.x);
        var dy = Math.round(centre.y + offset[1] - own.y);
        var tappable = !p.locationOnly && live;
        placePrinter(next, 'f:' + p.id, [p.lat, p.lng], spreadHtml(chipHtml(p, ' is-fanned'), dx, dy), {
          title: p.title,
          interactive: tappable,
          keyboard: tappable,
          zIndexOffset: p.selected ? 1600 : 1500
        }, tappable ? function () { notify({ type: 'printer', id: p.id }); } : null, null, spread);
      });
    }

    // A tap on a group: zoom in to where it comes apart. Shops in one building
    // never do, so the map goes to their street and spreads them round the
    // spot, or lists them when a fan would not fit. One group action per
    // camera move: a second tap while the map is still moving is ignored.
    function tapGroup(g, printers) {
      if (moving || pendingFan) return;
      var z = Math.round(map.getZoom());
      var animate = !MODEL.reduceMotion;
      userMove();
      fan = null;
      if (g.split != null) {
        map.setView([g.lat, g.lng], Math.max(g.split, z + 1), { animate: animate });
        return;
      }
      var target = Math.max(FAN_ZOOM, z);
      var def = (MODEL.printerGroups && MODEL.printerGroups.fans && MODEL.printerGroups.fans[g.key]) || null;
      var order = def ? def.members : g.members;
      pendingFan = { key: g.key, ids: order.map(function (i) { return printers[i].id; }), lat: g.lat, lng: g.lng, def: def };
      // The fan is committed when this move ends (moveend), never before.
      map.setView(fanCentre(pendingFan, target), target, { animate: animate });
    }

    // The visible map: the screen less the bottom panel and the controls on top.
    function visibleArea() {
      var size = map.getSize();
      var top = MODEL.fanInsetTop || 0;
      var bottom = size.y - (MODEL.padBottom || 0);
      return { width: size.x, height: size.y, top: top, bottom: bottom };
    }

    // Where the map must centre so the fan's ring sits in the middle of the visible map.
    function fanCentre(p, zoom) {
      var area = visibleArea();
      var box = p.def ? p.def.box : [0, 0, 0, 0];
      var want = L.point(area.width / 2 - (box[0] + box[2]) / 2, (area.top + area.bottom) / 2 - (box[1] + box[3]) / 2);
      var spot = map.project([p.lat, p.lng], zoom);
      return map.unproject(spot.subtract(want.subtract(L.point(area.width / 2, area.height / 2))), zoom);
    }

    // Mirrors fanFits in lib/pinGroups.ts: every target inside the visible
    // map and clear of every other chip drawn there.
    function fanFitsHere(p) {
      if (!p.def) return false;
      var area = visibleArea();
      var margin = 8;
      var spot = map.latLngToContainerPoint([p.lat, p.lng]);
      var others = drawnBoxes.filter(function (b) {
        return !b.ids.some(function (id) { return p.ids.indexOf(id) !== -1; });
      }).map(function (b) {
        var at = map.latLngToContainerPoint([b.lat, b.lng]);
        return { x: at.x, y: at.y, w: b.w + 8, h: Math.max(44, b.h + 8) };
      });
      return p.def.offsets.every(function (offset, i) {
        var w = p.def.targets[i][0], h = p.def.targets[i][1];
        var x = spot.x + offset[0], y = spot.y + offset[1];
        if (x - w / 2 < margin || x + w / 2 > area.width - margin) return false;
        if (y - h / 2 < area.top + margin || y + h / 2 > area.bottom - margin) return false;
        return others.every(function (o) {
          return Math.abs(x - o.x) >= (w + o.w) / 2 || Math.abs(y - o.y) >= (h + o.h) / 2;
        });
      });
    }

    function commitFan() {
      var p = pendingFan;
      pendingFan = null;
      if (!fanFitsHere(p)) {
        // Too many for a ring, or it would cover a neighbour: list them below the map.
        var printers = MODEL.printers || [];
        var listed = p.ids.filter(function (id) {
          return printers.some(function (row) { return row.id === id && !row.locationOnly; });
        });
        if (listed.length) notify({ type: 'group', ids: listed });
        return;
      }
      fan = { key: p.key, ids: p.ids.slice(), lat: p.lat, lng: p.lng };
      drawPrinterMarkers(MODEL);
      if (!fan) return;
      // Keyboard focus moves to the first revealed shop, not back to the page.
      var first = printerMarkers['f:' + fan.ids[0]];
      var el = first && first.marker.getElement && first.marker.getElement();
      if (el && el.focus) el.focus({ preventScroll: true });
    }

    function applyModel(m) {
      // Host messages can already be queued when the client grabs the pin.
      // Keep the marker and viewport under their finger until the drop.
      if (dragging) return;
      MODEL = m;
      var isDark = m.theme === 'dark';
      document.body.className = (isDark ? 'dark-attr' : '') + (m.searching ? ' is-searching' : '');
      document.getElementById('route-banner').className =
        'route-banner' + (m.routeUnavailable ? ' show' : '');
      document.getElementById('route-banner').style.top = (8 + (m.padTop || 0)) + 'px';

      if (!map) {
        map = L.map('map', { zoomControl: false, attributionControl: true });
        L.control.zoom({ position: 'bottomright' }).addTo(map);
        map.on('dragstart', function () { userDragging = true; userMove(); });
        map.on('dragend', function () { userDragging = false; });
        map.on('dblclick', userMove);
        var surface = map.getContainer();
        surface.addEventListener('wheel', userMove, { passive: true });
        surface.addEventListener('touchstart', function (e) {
          if (e.touches && e.touches.length > 1) userMove();
        }, { passive: true });
        // Zooming regroups the chips; zooming out past a fan folds it back.
        // The first view's zoomend comes before Leaflet's load, while the
        // first chips are still waiting to be added; redraw after they are.
        var regroup = function () {
          // Any zoom out folds a fan.
          var now = map.getZoom();
          if (fan && lastZoom != null && now < lastZoom) fan = null;
          lastZoom = now;
          if (MODEL.printers) drawPrinterMarkers(MODEL);
        };
        map.on('movestart zoomstart', function () { moving = true; });
        map.on('moveend', function () {
          moving = false;
          if (pendingFan && mapLoaded) commitFan();
          else if (pendingSelectCheck && mapLoaded && !userDragging && !userPannedForSelection) {
            pendingSelectCheck = false;
            ensureSelectedVisible(MODEL);
          } else {
            pendingSelectCheck = false;
          }
        });
        map.on('load', function () { mapLoaded = true; });
        // A smaller map (a rotated phone, a resized window) rechecks an open fan.
        map.on('resize', function () { if (MODEL.printers) drawPrinterMarkers(MODEL); });
        map.on('zoomend', function () {
          if (mapLoaded) regroup();
          else map.once('load', regroup);
        });
        // A tap on the map itself (not a chip) folds a fan.
        map.on('click', function () {
          if (!fan) return;
          fan = null;
          if (MODEL.printers) drawPrinterMarkers(MODEL);
        });
        var zoomButtons = surface.querySelectorAll('.leaflet-control-zoom a');
        for (var i = 0; i < zoomButtons.length; i++) zoomButtons[i].addEventListener('click', userMove);
        bindLongPress(surface);
      }
      if (m.recenterKey != null && m.recenterKey !== recenterKey) {
        if (recenterKey !== null) userMoved = false;
        recenterKey = m.recenterKey;
      }
      // The zoom buttons sit above the panel, not under it.
      var controlsBottom = (m.controlsBottom != null ? m.controlsBottom : m.padBottom) || 0;
      var cornerBox = document.querySelector('.leaflet-bottom.leaflet-right');
      if (cornerBox) cornerBox.style.marginBottom = controlsBottom + 'px';
      var zoomControl = document.querySelector('.leaflet-control-zoom');
      if (zoomControl) zoomControl.style.display = m.hideZoom ? 'none' : '';

      var carto = isDark && ${JSON.stringify(darkTiles)};
      var url = carto || ${JSON.stringify(LIGHT_TILES)};
      var attr = carto
        ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
      // Rebuild tiles only when the URL actually changes (a theme flip). A
      // pin update from search / Use my location must not reload the set.
      if (!tileLayer || tileLayer._url !== url) {
        if (tileLayer) map.removeLayer(tileLayer);
        tileLayer = L.tileLayer(url, { maxZoom: 19, attribution: attr }).addTo(map);
      }

      if (routeLayer) map.removeLayer(routeLayer);
      routeLayer = null;
      if (m.routeCoordinates && m.routeCoordinates.length >= 2) {
        // GeoJSON is [lon, lat]; Leaflet latLng expects [lat, lon].
        var latlngs = m.routeCoordinates.map(function (c) { return [c[1], c[0]]; });
        routeLayer = L.polyline(latlngs, {
          color: m.routeColor || '#FFDE58',
          weight: 5,
          opacity: m.riderStale ? 0.45 : 0.95,
          lineJoin: 'round',
          lineCap: 'round'
        }).addTo(map);
      }

      clearMarkers();
      if (!m.printers) clearPrinterMarkers();
      var bounds = [];
      if (m.pickup) {
        markers.push(L.marker([m.pickup.lat, m.pickup.lng], {
          icon: pinIcon('pickup', m.pickupMark || 'Shop', false, m.pickupLabel || ''),
          title: m.pickupLabel || m.pickupMark || 'Shop'
        }).addTo(map));
        bounds.push([m.pickup.lat, m.pickup.lng]);
      }
      if (accuracyLayer) map.removeLayer(accuracyLayer);
      accuracyLayer = null;
      if (m.dropoff) {
        if (m.pickable && m.accuracyMeters > 0) {
          var blue = isDark ? '#42A5F5' : '#1565C0';
          accuracyLayer = L.circle([m.dropoff.lat, m.dropoff.lng], {
            radius: m.accuracyMeters,
            color: blue, weight: 1, opacity: 0.6,
            fillColor: blue, fillOpacity: 0.10,
            interactive: false
          }).addTo(map);
        }
        // In the picker the pin can be picked up and dragged onto the door —
        // tapping alone meant guessing where a fingertip lands.
        var dropMarker = L.marker([m.dropoff.lat, m.dropoff.lng], {
          icon: m.selfDot
            ? L.divIcon({ className: '', html: '<div class="pself"><div class="pself-halo"></div><div class="pself-dot"></div></div>', iconSize: [44, 44], iconAnchor: [22, 22] })
            : pinIcon('dropoff', '', false, m.pickable ? '' : (m.dropoffLabel || '')),
          title: m.dropoffLabel || 'Your delivery address',
          draggable: !!m.pickable,
          autoPan: true
        }).addTo(map);
        if (m.pickable) {
          dropMarker.on('dragstart', function () {
            dragging = true;
            var el = dropMarker.getElement();
            if (el) el.classList.add('is-lifted');
            if (accuracyLayer) { map.removeLayer(accuracyLayer); accuracyLayer = null; }
            notify({ type: 'grab' });
          });
          dropMarker.on('dragend', function () {
            dragging = false;
            var at = dropMarker.getLatLng();
            placedByHand(at.lat, at.lng);
          });
        }
        markers.push(dropMarker);
        bounds.push([m.dropoff.lat, m.dropoff.lng]);
      }
      if (m.rider) {
        markers.push(L.marker([m.rider.lat, m.rider.lng], {
          icon: pinIcon('rider', '', m.riderStale, ''),
          title: m.riderStale ? 'Rider — last known position' : 'Rider'
        }).addTo(map));
        bounds.push([m.rider.lat, m.rider.lng]);
      }

      if (m.printers) {
        // Looking for printers: rings spread from the place, under every pin.
        if (m.searching && m.dropoff) {
          markers.push(L.marker([m.dropoff.lat, m.dropoff.lng], {
            icon: L.divIcon({
              className: '',
              html: '<div class="psearch' + (m.reduceMotion ? ' is-still' : '') + '"><div class="psearch-ring"></div><div class="psearch-ring"></div></div>',
              iconSize: [200, 200],
              iconAnchor: [100, 100]
            }),
            interactive: false,
            keyboard: false,
            zIndexOffset: -1000
          }).addTo(map));
        }
        drawPrinters(m, bounds);
        // The long-pressed spot waits for "Use this spot?". It is where the
        // finger was, so the view does not move to it.
        if (m.pending) {
          markers.push(L.marker([m.pending.lat, m.pending.lng], {
            icon: pinIcon('dropoff', '', false, ''),
            title: 'The spot you pressed',
            interactive: false,
            zIndexOffset: 2000
          }).addTo(map));
        }
        // Refit only when the place or the framed printers change: a tap that
        // picks a printer must not slide the map out from under the finger
        // unless the selected pin is obscured by the locate button or shop card.
        // Without a location the only point is the shop. Refit once the
        // card has been measured so the pin sits in the uncovered area.
        var single = m.frameSinglePrinter && !m.dropoff && bounds.length === 1;
        var key = JSON.stringify([m.dropoff && [m.dropoff.lat, m.dropoff.lng], m.frame || [], m.recenterKey || 0,
          single ? [bounds[0], m.padBottom] : null]);
        // The sheet is measured after the first draw, and grows when its list
        // loads: frame again, or the nearest shop stays behind it. Never while
        // a shop is picked, and never for a sheet that shrinks back.
        var picked = (m.printers || []).some(function (p) { return p.selected; });
        var covered = bounds.length >= 2 && !picked && (m.padBottom || 0) > printerFramePad;
        if ((key === printerFrameKey && !covered) || userMoved) {
          ensureSelectedVisible(m);
          return;
        }
        printerFrameKey = key;
        printerFramePad = m.padBottom || 0;
        if (bounds.length >= 2) map.fitBounds(bounds, Object.assign(fitOptions(m), { maxZoom: 16 }));
        else if (single) map.fitBounds(bounds, Object.assign(fitOptions(m), { maxZoom: 14, animate: false }));
        else if (bounds.length === 1) map.setView(bounds[0], 14, { animate: !m.reduceMotion });
        else map.setView([${DAVAO_CENTRE.lat}, ${DAVAO_CENTRE.lng}], ${DAVAO_CENTRE.zoom});
        ensureSelectedVisible(m);
        return;
      }

      // A pick moves one pin the client just put down. Refitting the view
      // there would slide the map out from under their finger.
      if (m.pickable && map.__ggPicked) {
        return;
      }
      if (userMoved) return;
      if (routeLayer) {
        try { map.fitBounds(routeLayer.getBounds(), fitOptions(m)); }
        catch (e) { /* keep previous view */ }
      } else if (bounds.length >= 2) {
        map.fitBounds(bounds, fitOptions(m));
      } else if (bounds.length === 1 && m.pickable) {
        // Close enough to see which building the tip is on. A rough GPS fix
        // shows its whole circle instead, so the client sees how far off
        // it might be.
        if (accuracyLayer && m.accuracyMeters > 40) {
          // From the point itself: a circle's own getBounds needs a map that
          // already has a view, and on first load this one has none yet.
          var reach = L.latLng(bounds[0]).toBounds(m.accuracyMeters * 2);
          map.fitBounds(reach, Object.assign(fitOptions(m), { maxZoom: ${PIN_ZOOM} }));
        } else {
          map.setView(bounds[0], ${PIN_ZOOM});
        }
      } else if (bounds.length === 1) {
        var only = L.latLngBounds([bounds[0], bounds[0]]);
        map.fitBounds(only, Object.assign(fitOptions(m), { maxZoom: 15 }));
      } else {
        // Downtown Davao, so an empty model still shows the city people
        // live in. (This used to open on Calinan, 25 km out.)
        map.setView([${DAVAO_CENTRE.lat}, ${DAVAO_CENTRE.lng}], ${DAVAO_CENTRE.zoom});
      }
    }

    // Tap-to-pin. Registered once; whether it does anything is read from the
    // current model at tap time, so switching the flag needs no page rebuild.
    function bindPicking() {
      if (!map || map.__ggPickBound) return;
      map.__ggPickBound = true;
      map.on('click', function (e) {
        if (!MODEL.pickable) return;
        placedByHand(e.latlng.lat, e.latlng.lng);
      });
    }

    applyModel(MODEL);
    bindPicking();
    // Printer maps accept host updates as soon as Leaflet is wired, without waiting for every map tile image to download.
    if (MODEL.printers) notify({ type: 'ready' });

    // Search / Use my location set the pin from JS. Clear the tap-guard so
    // the map pans to the new point; a finger-tap still skips that pan.
    function setExternalPin(lat, lng, accuracy) {
      if (dragging) return;
      if (typeof lat !== 'number' || typeof lng !== 'number') return;
      if (!isFinite(lat) || !isFinite(lng)) return;
      MODEL.dropoff = { lat: lat, lng: lng };
      MODEL.accuracyMeters = typeof accuracy === 'number' && accuracy > 0 ? accuracy : null;
      if (map) map.__ggPicked = false;
      // A new place to look at: follow it even if the client had panned.
      userMoved = false;
      applyModel(MODEL);
    }

    // Host can push updates without a full HTML reload: a whole model, or
    // (the web picker) a pin set by search or Use my location.
    function receive(raw) {
      var data = JSON.parse(raw);
      if (data && data.type === 'setPin') setExternalPin(data.lat, data.lng, data.accuracy);
      else applyModel(data);
    }
    document.addEventListener('message', function (e) {
      try { receive(e.data); } catch (err) {}
    });
    window.addEventListener('message', function (e) {
      // In a browser frame, only the page that drew this map may redraw it.
      if (window.parent !== window && e.source !== window.parent) return;
      try { receive(e.data); } catch (err) {}
    });
  </script>
</body>
</html>`;
}

/** What the delivery screen hands its map; see `components/DeliveryMap.tsx`. */
export type DeliveryMapInput = {
  theme: MapTheme;
  pickup: GeoPoint | null;
  dropoff: GeoPoint | null;
  rider: GeoPoint | null;
  stale: boolean;
  route: LonLat[];
  routed: boolean;
  routeColor: string;
  /** The origin pin's caption: GRIDGO's counter, never a shop. */
  pickupLabel: string;
  /** The word on the origin pin. GRIDGO, except an Express order collected at its shop. */
  pickupMark?: string;
  padTop?: number;
  padBottom?: number;
  controlsBottom?: number;
  hideZoom?: boolean;
  recenterKey?: number;
  reduceMotion?: boolean;
};

/** What a screen reader hears for the map: only what it actually shows (prodqa 1206). */
export function deliveryMapLabel(input: { pickup: unknown; dropoff: unknown; rider: unknown }): string {
  if (input.dropoff && input.rider) return "Map showing your delivery address and the rider";
  if (input.dropoff && input.pickup) return "Map showing the pickup and your delivery address";
  if (input.dropoff) return "Map showing your delivery address";
  if (input.rider) return "Map showing the rider";
  return "Map showing the shop";
}

/**
 * The model both map hosts push into the page — the WebView on a phone and
 * the iframe on the web — so the two can never draw a delivery differently.
 */
export function deliveryMapModel(input: DeliveryMapInput): MapModel {
  return {
    theme: input.theme,
    pickup: input.pickup,
    dropoff: input.dropoff,
    pickupLabel: input.pickup?.label || input.pickupLabel,
    pickupMark: input.pickupMark ?? "GRIDGO",
    dropoffLabel: input.dropoff?.label || "Your delivery address",
    routeCoordinates: input.route,
    routeColor: input.routeColor,
    rider: input.rider,
    riderStale: input.stale,
    // Only worth saying once the app actually tried to route.
    routeUnavailable: input.route.length >= 2 && !input.routed,
    padTop: input.padTop ?? 0,
    padBottom: input.padBottom ?? 0,
    controlsBottom: input.controlsBottom,
    hideZoom: input.hideZoom ?? false,
    recenterKey: input.recenterKey ?? 0,
    reduceMotion: input.reduceMotion ?? false,
  };
}

/** What the web picker posts into its frame to move the pin. */
export function setPinMessage(point: GeoPoint, accuracyMeters?: number | null): string {
  const accuracy =
    typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? Math.round(accuracyMeters)
      : null;
  return JSON.stringify({ type: "setPin", lat: point.lat, lng: point.lng, accuracy });
}

/** The picker's model: the drop-off alone, tappable and draggable. */
export function pickerMapModel(input: {
  theme: MapTheme;
  point: GeoPoint | null;
  accuracyMeters?: number | null;
  routeColor: string;
}): MapModel {
  return {
    theme: input.theme,
    pickup: null,
    dropoff: input.point,
    // No pickup point is drawn here at all; the label is inert.
    pickupLabel: "",
    dropoffLabel: "Drop-off",
    routeCoordinates: [],
    routeColor: input.routeColor,
    rider: null,
    riderStale: false,
    routeUnavailable: false,
    pickable: true,
    accuracyMeters: input.accuracyMeters ?? null,
  };
}

/** A message the map page posts back: a tap that set a pin, or the client moving the view. */
export type MapMessage =
  | { type: "pin"; lat: number; lng: number }
  | { type: "moved" }
  | { type: "grab" }
  | { type: "printer"; id: string }
  | { type: "longpress"; lat: number; lng: number }
  /** A same-building group too big to fan out: list these shops instead. */
  | { type: "group"; ids: string[] }
  /** Printer map script finished initializing and can receive host updates immediately. */
  | { type: "ready" };

export function parseMapMessage(data: unknown): MapMessage | null {
  if (typeof data !== "string") return null;
  try {
    const value = JSON.parse(data) as { type?: unknown; lat?: unknown; lng?: unknown; id?: unknown; ids?: unknown };
    if (value.type === "ready") return { type: "ready" };
    if (value.type === "printer" && typeof value.id === "string" && value.id) return { type: "printer", id: value.id };
    if (value.type === "group" && Array.isArray(value.ids) && value.ids.length > 0 && value.ids.length <= 500) {
      const ids = (value.ids as unknown[]).filter((id): id is string => typeof id === "string" && id.length > 0);
      if (ids.length === value.ids.length) return { type: "group", ids };
    }
    if (value.type === "moved") return { type: "moved" };
    if (value.type === "grab") return { type: "grab" };
    if (value.type === "pin" && typeof value.lat === "number" && typeof value.lng === "number") {
      return { type: "pin", lat: value.lat, lng: value.lng };
    }
    if (value.type === "longpress" && Number.isFinite(value.lat) && Number.isFinite(value.lng)) {
      return { type: "longpress", lat: value.lat as number, lng: value.lng as number };
    }
  } catch {
    // Anything else on the channel is not ours.
  }
  return null;
}

/**
 * Express "Who prints it?" (gridgo-client#478, 1A336F51): the client's place
 * — a blue "you are here" dot only when the phone measured it, else the
 * ordinary drop-off pin for a saved or pinned place — and every printer as a price chip round it. The view frames
 * the place and the pins; `recenterKey` brings it back after a pan. A tap on
 * a chip is posted back and opens that printer's card.
 */
export function printerMapModel(input: {
  theme: MapTheme;
  place: (GeoPoint & { label?: string; measured?: boolean }) | null;
  printers: PrinterPin[];
  routeColor: string;
  padBottom: number;
  frameSinglePrinter?: boolean;
  recenterKey: number;
  /** The printers the first view frames: the nearest few (see `framedPrinterIds`). Default: all. */
  frame?: string[];
  /** A long press posts its spot (gridgo-client#499). */
  longPress?: boolean;
  /** The long-pressed spot, until the client confirms or cancels it. */
  pending?: GeoPoint | null;
  /** The read for this place has not answered (gridgo-client#546). */
  searching?: boolean;
  /** One still ring instead of spreading ones. */
  reduceMotion?: boolean;
  /** The chips that overlap at each zoom, grouped (`pinGroupsByZoom`). */
  groups?: PinGroups | null;
  /** Controls over the top of the map that a fan must not sit under. */
  fanInsetTop?: number;
  /** Top-right control footprint (my-location button) that a selected pin stays clear of. */
  locateInset?: { width: number; height: number } | null;
}): MapModel {
  return {
    theme: input.theme,
    pickup: null,
    dropoff: input.place ? { lat: input.place.lat, lng: input.place.lng } : null,
    pickupLabel: "",
    dropoffLabel: input.place?.label || "You",
    routeCoordinates: [],
    routeColor: input.routeColor,
    rider: null,
    riderStale: false,
    routeUnavailable: false,
    printers: input.printers,
    frameSinglePrinter: input.frameSinglePrinter,
    printerGroups: input.groups ?? null,
    fanInsetTop: input.fanInsetTop ?? 0,
    locateInset: input.locateInset ?? null,
    // Refit when the framed set changes, not when one is tapped.
    frame: (input.frame ?? input.printers.map((pin) => pin.id)).slice().sort(),
    // A saved address is not where the client is: only a measured point is "you are here".
    selfDot: input.place?.measured === true,
    padBottom: input.padBottom,
    controlsBottom: input.padBottom,
    recenterKey: input.recenterKey,
    hideZoom: true,
    longPress: input.longPress ?? false,
    pending: input.pending ?? null,
    searching: input.searching ?? false,
    reduceMotion: input.reduceMotion ?? false,
  };
}

export type SelectedPinPanInput = {
  /** Selected chip centre in map container pixels. */
  x: number;
  y: number;
  /** Selected chip width and height in pixels. */
  width: number;
  height: number;
  /** Map container dimensions in pixels. */
  mapWidth: number;
  mapHeight: number;
  /** Top inset and bottom panel height in pixels. */
  padTop?: number;
  padBottom?: number;
  /** Attribution bar height above padBottom in pixels. */
  attributionHeight?: number;
  /** Top-right my-location button footprint to keep clear of. */
  locateInset?: { width: number; height: number } | null;
  /** Breathing room around edges and overlays. */
  margin?: number;
};

/**
 * Minimal Leaflet `panBy([dx, dy])` offset so a selected pin chip stays clear
 * of the map edges, the bottom shop card (and attribution), and the top-right
 * my-location button. Returns `{ dx: 0, dy: 0 }` when already clear.
 *
 * Mirrors `computeSelectedPan` embedded in `buildMapHtml`.
 */
export function selectedPinPanOffset(input: SelectedPinPanInput): { dx: number; dy: number } {
  const margin = input.margin ?? 12;
  const padTop = input.padTop ?? 0;
  const padBottom = input.padBottom ?? 0;
  const attrH = input.attributionHeight ?? 0;
  const hw = input.width / 2;
  const hh = input.height / 2;
  const safeLeft = margin + hw;
  const safeRight = input.mapWidth - margin - hw;
  const safeTop = padTop + margin + hh;
  const safeBottom = input.mapHeight - padBottom - attrH - margin - hh;
  let tx = input.x;
  let ty = input.y;
  if (safeLeft <= safeRight) tx = Math.min(safeRight, Math.max(safeLeft, tx));
  else tx = input.mapWidth / 2;
  if (safeTop <= safeBottom) ty = Math.min(safeBottom, Math.max(safeTop, ty));
  else ty = (padTop + Math.max(padTop, input.mapHeight - padBottom)) / 2;
  const inset = input.locateInset;
  if (inset && inset.width > 0 && inset.height > 0) {
    const avoidLeft = input.mapWidth - inset.width - margin;
    const avoidBottom = inset.height + margin;
    if (tx + hw > avoidLeft && ty - hh < avoidBottom) {
      const downY = avoidBottom + hh;
      const leftX = avoidLeft - hw;
      const canDown = downY <= safeBottom;
      const canLeft = leftX >= safeLeft;
      if (canDown && (!canLeft || Math.abs(downY - ty) <= Math.abs(tx - leftX))) {
        ty = downY;
      } else if (canLeft) {
        tx = leftX;
      } else {
        tx = Math.max(safeLeft, leftX);
      }
    }
  }
  return { dx: Math.round(input.x - tx), dy: Math.round(input.y - ty) };
}
