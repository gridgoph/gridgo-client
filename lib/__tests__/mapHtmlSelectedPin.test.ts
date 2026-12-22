/** @jest-environment jsdom */
import { buildMapHtml, parseMapMessage, printerMapModel, selectedPinPanOffset, type MapModel } from "@/lib/mapHtml";
import type { PrinterPin } from "@/lib/printerMap";

const LOCATE_INSET = { width: 72, height: 72 };
const MAP_W = 390;
const MAP_H = 680;
const ATTR_H = 24;

type Handler = (...args: unknown[]) => void;

type EmbeddedComputePan = (
  x: number,
  y: number,
  w: number,
  h: number,
  mapW: number,
  mapH: number,
  padTop: number,
  padBottom: number,
  attrH: number,
  locateInset: { width: number; height: number } | null,
) => [number, number];

/**
 * Loads the actual HTML <script> produced by `buildMapHtml` against a minimal
 * Leaflet stub (same pattern as `mapHtmlPinGroups.test.ts`) so tests exercise
 * the embedded `computeSelectedPan`, `ensureSelectedVisible`, and drag guards
 * that actually run inside the WebView / iframe.
 */
function loadMapPage(initial: MapModel, coordsToPixels: Record<string, [number, number]>) {
  const listeners: Record<string, Handler[]> = {};
  const emit = (event: string) => {
    for (const fn of listeners[event] ?? []) fn();
  };
  let offsetX = 0;
  let offsetY = 0;
  const pans: [number, number][] = [];
  const container = document.createElement("div");
  const attr = document.createElement("div");
  attr.className = "leaflet-control-attribution";
  Object.defineProperty(attr, "offsetHeight", { value: ATTR_H - 6, configurable: true });

  const map = {
    on(events: string, fn: Handler) {
      for (const name of events.split(/\s+/)) {
        if (!name) continue;
        (listeners[name] ??= []).push(fn);
      }
      return map;
    },
    once(name: string, fn: Handler) {
      const wrapped = () => {
        listeners[name] = (listeners[name] ?? []).filter((entry) => entry !== wrapped);
        fn();
      };
      (listeners[name] ??= []).push(wrapped);
      return map;
    },
    getContainer: () => container,
    getSize: () => ({ x: MAP_W, y: MAP_H }),
    getZoom: () => 15,
    latLngToContainerPoint: ([lat, lng]: [number, number]) => {
      const key = `${lat},${lng}`;
      const [bx, by] = coordsToPixels[key] ?? [MAP_W / 2, MAP_H / 2];
      return { x: bx - offsetX, y: by - offsetY };
    },
    containerPointToLatLng: () => ({ lat: 7.07, lng: 125.61 }),
    fitBounds: jest.fn(() => {
      emit("load");
      emit("zoomend");
    }),
    setView: () => {
      emit("load");
      emit("zoomend");
    },
    panBy: ([dx, dy]: [number, number]) => {
      pans.push([dx, dy]);
      emit("movestart");
      offsetX += dx;
      offsetY += dy;
      emit("moveend");
    },
    removeLayer: () => undefined,
  };

  const L = {
    map: () => map,
    control: { zoom: () => ({ addTo: () => undefined }) },
    tileLayer: (url: string) => ({ _url: url, addTo: () => ({ _url: url }) }),
    divIcon: (opts: { html?: string }) => opts,
    polyline: () => ({ addTo: () => ({ getBounds: () => null }) }),
    circle: () => ({ addTo: () => undefined }),
    marker: () => ({
      addTo: () => ({
        on: () => undefined,
        getElement: () => document.createElement("div"),
      }),
    }),
  };

  const html = buildMapHtml(initial);
  document.body.innerHTML = '<div id="route-banner"></div><div id="map"></div>';
  document.body.appendChild(attr);
  const script = html.slice(html.lastIndexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
  const posted: unknown[] = [];
  const win = window as unknown as Record<string, unknown>;
  win.L = L;
  win.ReactNativeWebView = { postMessage: (text: string) => posted.push(JSON.parse(text)) };

  const run = new Function(`${script}\nreturn { applyModel, computeSelectedPan };`) as () => {
    applyModel: (model: MapModel) => void;
    computeSelectedPan: EmbeddedComputePan;
  };
  const { applyModel, computeSelectedPan } = run();

  return {
    fit: map.fitBounds,
    apply: applyModel,
    computeSelectedPan,
    pans,
    posted,
    emit,
    dragBy: (dx: number, dy: number) => {
      emit("dragstart");
      emit("movestart");
      offsetX += dx;
      offsetY += dy;
      emit("dragend");
      emit("moveend");
    },
  };
}

function pin(id: string, lat: number, lng: number, selected = false): PrinterPin {
  return {
    id,
    kind: "shop",
    lat,
    lng,
    label: "₱12",
    open: true,
    verified: true,
    selected,
    area: null,
    title: id,
  };
}

function makeModel(pins: PrinterPin[], padBottom = 230): MapModel {
  return printerMapModel({
    theme: "light",
    place: { lat: 7.07, lng: 125.61, label: "Home" },
    printers: pins,
    routeColor: "#FFDE58",
    padBottom,
    recenterKey: 0,
    locateInset: LOCATE_INSET,
  });
}

describe("embedded computeSelectedPan parity with selectedPinPanOffset", () => {
  const cases = [
    { name: "already clear", x: 180, y: 220, mapH: 680, padBottom: 230 },
    { name: "under top-right locate button", x: 340, y: 42, mapH: 680, padBottom: 230 },
    { name: "near bottom-right and shop card", x: 372, y: 440, mapH: 680, padBottom: 230 },
    { name: "tight vertical height moves left", x: 325, y: 50, mapH: 380, padBottom: 230 },
  ];

  it("matches selectedPinPanOffset across all geometry cases", () => {
    const page = loadMapPage(makeModel([]), {});
    for (const c of cases) {
      const ts = selectedPinPanOffset({
        x: c.x,
        y: c.y,
        width: 96,
        height: 42,
        mapWidth: MAP_W,
        mapHeight: c.mapH,
        padTop: 0,
        padBottom: c.padBottom,
        attributionHeight: ATTR_H,
        locateInset: LOCATE_INSET,
      });
      const embedded = page.computeSelectedPan(c.x, c.y, 96, 42, MAP_W, c.mapH, 0, c.padBottom, ATTR_H, LOCATE_INSET);
      expect(embedded).toEqual([ts.dx, ts.dy]);
    }
    expect(page.posted).toContainEqual({ type: "ready" });
    expect(parseMapMessage(JSON.stringify({ type: "ready" }))).toEqual({ type: "ready" });
  });
});

describe("embedded ensureSelectedVisible and user-pan respect", () => {
  const NE: [number, number] = [7.088, 125.625];
  const SE: [number, number] = [7.058, 125.625];
  const MID: [number, number] = [7.073, 125.612];
  const PIXELS: Record<string, [number, number]> = {
    [`${NE[0]},${NE[1]}`]: [340, 42],
    [`${SE[0]},${SE[1]}`]: [372, 440],
    [`${MID[0]},${MID[1]}`]: [180, 220],
  };

  it("pans a selected pin clear of the top-right locate button and bottom-right shop card, and skips when already clear", () => {
    const page = loadMapPage(makeModel([pin("ne", ...NE), pin("se", ...SE), pin("mid", ...MID)]), PIXELS);
    expect(page.pans).toEqual([]);

    // Selecting an already-clear pin does not pan.
    page.apply(makeModel([pin("ne", ...NE), pin("se", ...SE), pin("mid", ...MID, true)], 230));
    expect(page.pans).toEqual([]);

    // Selecting the NE pin under the locate button pans it clear.
    page.apply(makeModel([pin("ne", ...NE, true), pin("se", ...SE), pin("mid", ...MID)], 230));
    expect(page.pans).toHaveLength(1);
    expect(page.pans[0][0] !== 0 || page.pans[0][1] !== 0).toBe(true);

    // Selecting the SE pin near the bottom-right & card pans it into view.
    page.apply(makeModel([pin("ne", ...NE), pin("se", ...SE, true), pin("mid", ...MID)], 230));
    expect(page.pans).toHaveLength(2);
    expect(page.pans[1][0]).toBeGreaterThan(0);
    expect(page.pans[1][1]).toBeGreaterThan(0);
  });

  it("does not undo the client's hand pan on card-height changes, only when selection changes", () => {
    const page = loadMapPage(makeModel([pin("ne", ...NE), pin("se", ...SE)], 230), PIXELS);

    // Select SE pin (pans once to clear card).
    page.apply(makeModel([pin("ne", ...NE), pin("se", ...SE, true)], 230));
    expect(page.pans).toHaveLength(1);

    // Client deliberately drags SE pin out of view behind the bottom/right card,
    // while keeping NE clipped near the top-right locate button.
    page.dragBy(-60, 0);
    expect(page.pans).toHaveLength(1);

    // Card grows taller (e.g. expanding the fee explainer) while SE is still selected: must NOT pan back.
    page.apply(makeModel([pin("ne", ...NE), pin("se", ...SE, true)], 275));
    expect(page.pans).toHaveLength(1);

    // Client then taps a DIFFERENT pin (NE, currently clipped at top-right under locate button): DOES pan to clear it.
    page.apply(makeModel([pin("ne", ...NE, true), pin("se", ...SE)], 230));
    expect(page.pans).toHaveLength(2);
  });

  it("does not apply a deferred pan right after a client drag ends", () => {
    const page = loadMapPage(makeModel([pin("se", ...SE, true)], 230), PIXELS);
    const before = page.pans.length;

    // Client starts dragging, a model update arrives mid-drag with taller padBottom, then client lifts finger.
    page.emit("dragstart");
    page.emit("movestart");
    page.apply(makeModel([pin("se", ...SE, true)], 290));
    page.emit("dragend");
    page.emit("moveend");

    expect(page.pans).toHaveLength(before);
  });
});

// The sheet is measured after the first draw: framed once for a short sheet, the nearest shop sat behind the full one.
it("frames the shops again when the sheet grows over them, but not once a shop is picked or the map is moved", () => {
  const pins = (selected = false) => [pin("near", 7.071, 125.611, selected), pin("far", 7.088, 125.625)];
  const page = loadMapPage(makeModel(pins(), 0), {});
  expect(page.fit).toHaveBeenCalledTimes(1);
  page.apply(makeModel(pins(), 320));
  expect(page.fit).toHaveBeenCalledTimes(2);
  expect(page.fit).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ paddingBottomRight: [36, 356] }));
  // Shrinking back, picking a shop with a taller card, and unpicking it all leave the map still.
  page.apply(makeModel(pins(), 200));
  page.apply(makeModel(pins(true), 400));
  page.apply(makeModel(pins(), 320));
  expect(page.fit).toHaveBeenCalledTimes(2);
  page.dragBy(-60, 0);
  page.apply(makeModel(pins(), 420));
  expect(page.fit).toHaveBeenCalledTimes(2);
});

it("frames a lone printer above the measured card without a phone location", () => {
  const model = { ...makeModel([pin("only", 7.08, 125.62, true)]), dropoff: null };
  const page = loadMapPage(model, {});
  expect(page.fit).not.toHaveBeenCalled();
  page.apply({ ...model, frameSinglePrinter: true });
  page.apply({ ...model, frameSinglePrinter: true, padBottom: 350 });
  expect(page.fit).toHaveBeenCalledTimes(2);
  expect(page.fit).toHaveBeenLastCalledWith([[7.08, 125.62]], expect.objectContaining({
    paddingBottomRight: [36, 386], maxZoom: 14,
  }));
});
