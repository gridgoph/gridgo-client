import {
  buildMapHtml,
  deliveryMapLabel,
  deliveryMapModel,
  externalPinScript,
  parseMapMessage,
  type MapModel,
} from "@/lib/mapHtml";

const model: MapModel = {
  theme: "light",
  pickup: { lat: 7.064, lng: 125.6085, label: "PrintRight Davao" },
  dropoff: { lat: 7.0853, lng: 125.6137, label: "Bajada, Davao City" },
  pickupLabel: "Print shop",
  dropoffLabel: "Your delivery address",
  routeCoordinates: [
    [125.6085, 7.064],
    [125.6137, 7.0853],
  ],
  routeColor: "#FFDE58",
  rider: { lat: 7.07, lng: 125.611 },
  riderStale: false,
  routeUnavailable: false,
};

describe("buildMapHtml", () => {
  it("uses OpenStreetMap tiles and no Google Maps", () => {
    const html = buildMapHtml(model);
    expect(html).toContain("tile.openstreetmap.org");
    expect(html.toLowerCase()).not.toContain("google");
    expect(html.toLowerCase()).not.toContain("api_key");
    expect(html.toLowerCase()).not.toContain("apikey");
  });

  it("keeps OSM attribution, which the tile licence requires", () => {
    expect(buildMapHtml(model)).toContain("openstreetmap.org/copyright");
  });

  it("pins Leaflet with subresource integrity", () => {
    const html = buildMapHtml(model);
    // Third-party script runs inside the app's WebView; a swapped CDN response
    // must not execute.
    expect(html).toMatch(/leaflet\.js"\s+integrity="sha384-[A-Za-z0-9+/=]+"/);
    expect(html).toMatch(/leaflet\.css"\s+integrity="sha384-[A-Za-z0-9+/=]+"/);
    expect(html).toContain('crossorigin="anonymous"');
  });

  it("is dark from the first paint in Dark, before its script runs", () => {
    expect(buildMapHtml({ ...model, theme: "dark" })).toMatch(/html, body, #map \{[^}]*background: #1e1e1e;/);
    expect(buildMapHtml({ ...model, theme: "light" })).toMatch(/html, body, #map \{[^}]*background: #f0f0f0;/);
  });

  it("uses dark CARTO tiles only with a key and otherwise shades the OSM tile layer", () => {
    const previous = process.env.EXPO_PUBLIC_CARTO_API_KEY;
    try {
      process.env.EXPO_PUBLIC_CARTO_API_KEY = "test-key";
      const dark = buildMapHtml({ ...model, theme: "dark" });
      expect(dark).toContain("basemaps.cartocdn.com/dark_all");
      expect(dark).toContain("carto.com/attributions");
      expect(dark).not.toContain(".dark-attr .leaflet-tile-pane");
      delete process.env.EXPO_PUBLIC_CARTO_API_KEY;
      const fallback = buildMapHtml({ ...model, theme: "dark" });
      expect(fallback).not.toContain("basemaps.cartocdn.com");
      expect(fallback).toContain("tile.openstreetmap.org");
      expect(fallback).toContain(".dark-attr .leaflet-tile-pane");
    } finally {
      if (previous === undefined) delete process.env.EXPO_PUBLIC_CARTO_API_KEY;
      else process.env.EXPO_PUBLIC_CARTO_API_KEY = previous;
    }
  });

  it("carries the model into the document", () => {
    const html = buildMapHtml(model);
    expect(html).toContain('"riderStale":false');
    expect(html).toContain("125.6085");
  });

  it("escapes angle brackets so a label cannot break out of the script", () => {
    const html = buildMapHtml({
      ...model,
      dropoffLabel: "</script><img src=x onerror=alert(1)>",
    });
    expect(html).not.toContain("</script><img");
    expect(html).toContain("\\u003c");
  });

  it("uses the design system's route colour and leaves pins monochrome", () => {
    const html = buildMapHtml(model);
    // Yellow is a finite budget; on this screen the route line spends it.
    expect(html).toContain('"routeColor":"#FFDE58"');
    expect(html).not.toContain("background: #FFDE58");
  });

  it("can move a pin from the host without rebuilding the document", () => {
    const html = buildMapHtml(model);
    expect(html).toContain("function setExternalPin");
    expect(externalPinScript({ lat: 7.073, lng: 125.613 })).toContain("7.073");
    expect(externalPinScript({ lat: 7.073, lng: 125.613 })).toContain("125.613");
  });

  it("draws the drop-off as the rider's teardrop, client skin, standing on the street", () => {
    const html = buildMapHtml(model);
    expect(html).toContain("M17 45.6C17 45.6 3.2 27.9 3.2 17.6A13.8 13.8 0 1 1 30.8 17.6C30.8 27.9 17 45.6 17 45.6Z");
    expect(html).toContain("fill: '#FFFFFF'");
    expect(html).toContain("stroke: '#1a1a1a'");
    expect(html).toContain("iconAnchor: [17, 45]");
    expect(html).toContain("pin-tip");
    expect(html).not.toMatch(/\.pin-dropoff \.pin-mark/);
  });
});

describe("delivery map model", () => {
  it("keeps pins clear of the panel and names the counter, never a shop", () => {
    const model = deliveryMapModel({
      theme: "light",
      pickup: null,
      dropoff: { lat: 7.07, lng: 125.61 },
      rider: { lat: 7.08, lng: 125.61 },
      stale: true,
      route: [],
      routed: false,
      routeColor: "#FFDE58",
      pickupLabel: "GRIDGO Office",
      padTop: 90,
      padBottom: 240,
    });
    expect(model).toMatchObject({ padTop: 90, padBottom: 240, riderStale: true, pickupMark: "GRIDGO" });
    expect(model.dropoffLabel).toBe("Your delivery address");
    expect(model.routeUnavailable).toBe(false);
  });

  it("reads only its own messages back from the page", () => {
    expect(parseMapMessage(JSON.stringify({ type: "moved" }))).toEqual({ type: "moved" });
    expect(parseMapMessage(JSON.stringify({ type: "pin", lat: 7, lng: 125 }))).toEqual({ type: "pin", lat: 7, lng: 125 });
    expect(parseMapMessage("not json")).toBeNull();
    expect(parseMapMessage({ type: "moved" })).toBeNull();
  });

  it("labels an old rider position on the map in words", () => {
    const html = buildMapHtml(model);
    expect(html).toContain("Last known position");
    expect(html).toContain("paddingBottomRight");
  });
});

// gridgo-api#530 (UX review C1): an Ask price pin is smaller and quieter than a priced pin, and drawn under it.
describe("Ask price pins", () => {
  it("styles an Ask pin compactly and stacks it under the priced pins", () => {
    const html = buildMapHtml(model);
    expect(html).toContain("(p.ask ? ' is-ask' : '')");
    expect(html).toMatch(/\.pchip\.is-ask \{ height: 28px;[^}]*font: 600 12px/);
    expect(html).toContain("(p.ask ? 50 : (p.open ? 100 : 0))");
  });
});

describe("deliveryMapLabel (prodqa 1206)", () => {
  const point = { lat: 7.07, lng: 125.6 };
  it("names only what the map shows", () => {
    expect(deliveryMapLabel({ pickup: point, dropoff: null, rider: null })).toBe("Map showing the shop");
    expect(deliveryMapLabel({ pickup: point, dropoff: point, rider: null })).toBe("Map showing the pickup and your delivery address");
    expect(deliveryMapLabel({ pickup: point, dropoff: point, rider: point })).toBe("Map showing your delivery address and the rider");
    expect(deliveryMapLabel({ pickup: null, dropoff: point, rider: null })).toBe("Map showing your delivery address");
  });
});

it("sets a long word on a pin to the head's inner width, so GRIDGO is never cut off (prodqa 1206)", () => {
  const html = buildMapHtml(deliveryMapModel({ theme: "light", pickup: null, dropoff: null, rider: null, stale: false, route: [], routed: false, routeColor: "#FFDE58", pickupLabel: "" }));
  expect(html).toContain('textLength="21" lengthAdjust="spacingAndGlyphs"');
});
