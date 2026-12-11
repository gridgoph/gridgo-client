/** @jest-environment jsdom */
import { buildMapHtml, printerMapModel, type MapModel } from "@/lib/mapHtml";
import type { PrinterPin } from "@/lib/printerMap";

type DrawnMarker = {
  html: string;
  zIndexOffset: number;
  title: string;
};

function drawPinsInMap(pins: PrinterPin[], theme: "light" | "dark" = "light") {
  const drawn: DrawnMarker[] = [];
  const listeners: Record<string, (() => void)[]> = {};
  const emit = (event: string) => {
    for (const fn of listeners[event] ?? []) fn();
  };
  const container = document.createElement("div");
  const map = {
    on(events: string, fn: () => void) {
      for (const name of events.split(/\s+/)) {
        if (name) (listeners[name] ??= []).push(fn);
      }
      return map;
    },
    once(name: string, fn: () => void) {
      (listeners[name] ??= []).push(fn);
      return map;
    },
    getContainer: () => container,
    getSize: () => ({ x: 390, y: 680 }),
    getZoom: () => 15,
    latLngToContainerPoint: () => ({ x: 195, y: 340 }),
    containerPointToLatLng: () => ({ lat: 7.07, lng: 125.61 }),
    fitBounds: () => {
      emit("load");
      emit("zoomend");
    },
    setView: () => {
      emit("load");
      emit("zoomend");
    },
    panBy: () => undefined,
    removeLayer: () => undefined,
  };
  const L = {
    map: () => map,
    control: { zoom: () => ({ addTo: () => undefined }) },
    tileLayer: (url: string) => ({ _url: url, addTo: () => ({ _url: url }) }),
    divIcon: (opts: { html?: string }) => opts,
    polyline: () => ({ addTo: () => ({ getBounds: () => null }) }),
    circle: () => ({ addTo: () => undefined }),
    marker: (_at: [number, number], opts: { icon?: { html?: string }; zIndexOffset?: number; title?: string }) => {
      if (opts.icon?.html && opts.icon.html.includes("pchip")) {
        drawn.push({ html: opts.icon.html, zIndexOffset: opts.zIndexOffset ?? 0, title: opts.title ?? "" });
      }
      return {
        addTo: () => ({
          on: () => undefined,
          getElement: () => document.createElement("div"),
        }),
      };
    },
  };

  const model: MapModel = printerMapModel({
    theme,
    place: { lat: 7.07, lng: 125.61, label: "Home" },
    printers: pins,
    routeColor: "#FFDE58",
    padBottom: 140,
    recenterKey: 0,
  });
  const html = buildMapHtml(model);
  document.body.innerHTML = '<div id="route-banner"></div><div id="map"></div>';
  const script = html.slice(html.lastIndexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
  const win = window as unknown as Record<string, unknown>;
  win.L = L;
  win.ReactNativeWebView = { postMessage: () => undefined };
  new Function(script)();
  return { html, drawn };
}

describe("closed-price pins in mapHtml (gridgo-api#597)", () => {
  it("renders closed_hours pins with moon, blue verified tick, behind open pins, and white ring on selection", () => {
    const pins: PrinterPin[] = [
      {
        id: "open_v",
        kind: "shop",
        lat: 7.071,
        lng: 125.611,
        label: "₱45",
        priceMinor: 4500,
        open: true,
        verified: true,
        selected: false,
        area: null,
        title: "Sample Open, ₱45",
      },
      {
        id: "closed_v",
        kind: "shop",
        lat: 7.072,
        lng: 125.612,
        label: "₱35",
        priceMinor: null,
        open: false,
        closedPrice: true,
        verified: true,
        selected: false,
        area: null,
        title: "Sample Closed Verified, ₱35, Closed today · Opens Mon 8:00 AM",
      },
      {
        id: "closed_s",
        kind: "shop",
        lat: 7.073,
        lng: 125.613,
        label: "₱30",
        priceMinor: null,
        open: false,
        closedPrice: true,
        verified: false,
        selected: true,
        area: null,
        title: "Sample Closed Starter, ₱30, Closed today · Opens Mon 8:00 AM",
      },
      {
        id: "hold",
        kind: "shop",
        lat: 7.074,
        lng: 125.614,
        label: "Closed",
        priceMinor: null,
        open: false,
        verified: false,
        unavailable: true,
        selected: false,
        area: null,
        title: "Sample Hold, Closed now",
      },
    ];

    const { html, drawn } = drawPinsInMap(pins, "dark");

    // Styles match spec colours: open #1E7F4F, grey icon #A0A0A0, grey text #7A7A7A / dark #9A9A9A, blue tick #2F6FED, white ring when tapped.
    expect(html).toContain("background: #1E7F4F");
    expect(html).toContain(".pchip.is-closed .pchip-icon { background: #A0A0A0; }");
    expect(html).toContain(".pchip.is-closed { color: #7A7A7A; }");
    expect(html).toContain(".dark-attr .pchip.is-closed { color: #9A9A9A; }");
    expect(html).toContain("background: #2F6FED");
    expect(html).toContain(".pchip.is-closed-price.is-selected");
    expect(html).toContain("border: 2px solid #ffffff");

    const openMarker = drawn.find((m) => m.title.startsWith("Sample Open"))!;
    const closedVerified = drawn.find((m) => m.title.startsWith("Sample Closed Verified"))!;
    const closedSelected = drawn.find((m) => m.title.startsWith("Sample Closed Starter"))!;
    const holdMarker = drawn.find((m) => m.title.startsWith("Sample Hold"))!;

    // Open verified: blue tick, no moon, above closed pins.
    expect(openMarker.html).toContain("pchip-tick");
    expect(openMarker.html).not.toContain("pchip-moon");
    expect(openMarker.zIndexOffset).toBe(100);

    // Closed-hours verified: greyed with moon AND blue verified tick, behind open pins.
    expect(closedVerified.html).toContain("is-closed is-closed-price");
    expect(closedVerified.html).toContain("<span>₱35</span>");
    expect(closedVerified.html).toContain("pchip-moon");
    expect(closedVerified.html).toContain("pchip-tick");
    expect(closedVerified.zIndexOffset).toBe(0);
    expect(closedVerified.zIndexOffset).toBeLessThan(openMarker.zIndexOffset);

    // Selected closed-hours unverified: stays grey with white ring class, has moon, no blue tick.
    expect(closedSelected.html).toContain("is-closed is-closed-price is-selected");
    expect(closedSelected.html).toContain("pchip-moon");
    expect(closedSelected.html).not.toContain("pchip-tick");

    // On-hold: plain Closed, no moon, no blue tick.
    expect(holdMarker.html).toContain("is-closed is-unavailable");
    expect(holdMarker.html).toContain("<span>Closed</span>");
    expect(holdMarker.html).not.toContain("pchip-moon");
    expect(holdMarker.html).not.toContain("pchip-tick");
  });
});
