/**
 * @jest-environment jsdom
 */
import { buildMapHtml, printerMapModel, type MapModel } from "@/lib/mapHtml";
import { FAN_ZOOM, pinGroupsByZoom, projectPoint } from "@/lib/pinGroups";
import type { PrinterPin } from "@/lib/printerMap";
import { DEFAULT_ZOOM, LONE_SHOPS, MAP_FIXTURE, pin, UM_BOLTON, UM_MATINA } from "@/test/pinGroupFixtures";

// The page itself, run against a stand-in for Leaflet that records what the
// page asks of the map: which chips it draws, where a tap zooms to, and what
// a tap posts back.

type Handler = (event?: unknown) => void;
type FakeMarker = {
  latlng: [number, number];
  options: { icon: { html: string }; title?: string; interactive?: boolean };
  handlers: Record<string, Handler>;
  element: HTMLElement;
  click: () => void;
};

type Point = { x: number; y: number; subtract: (other: Point) => Point };
const point = (x: number, y: number): Point => ({ x, y, subtract: (other) => point(x - other.x, y - other.y) });
const WIDTH = 360;
const HEIGHT = 740;

/** Web Mercator back from 256px-tile pixels, to move the fake camera. */
function unprojectPoint(at: { x: number; y: number }, zoom: number): [number, number] {
  const scale = 256 * 2 ** zoom;
  const lng = (at.x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * at.y) / scale;
  return [(180 / Math.PI) * Math.atan(Math.sinh(n)), lng];
}

type Page = {
  markers: () => FakeMarker[];
  chips: () => FakeMarker[];
  map: {
    zoom: number;
    /** The map's size on screen; change it, then fire "resize". */
    size: Point;
    setView: jest.Mock;
    fire: (name: string) => void;
    /** Hold animated camera moves until `finish`, as Leaflet's zoom animation does. */
    hold: boolean;
    finish: () => void;
  };
  posted: unknown[];
  apply: (model: MapModel) => void;
};

function loadPage(model: MapModel, zoom = DEFAULT_ZOOM): Page {
  const live: FakeMarker[] = [];
  const handlers: Record<string, Handler[]> = {};
  const container = document.createElement("div");
  let center: [number, number] = [7.07, 125.6];
  let held: (() => void) | null = null;
  const asLatLng = (at: unknown): [number, number] =>
    Array.isArray(at) ? [at[0] as number, at[1] as number] : [(at as { lat: number }).lat, (at as { lng: number }).lng];
  type FakeMap = Page["map"] & Record<string, unknown>;
  const map: FakeMap = {
    zoom,
    size: point(WIDTH, HEIGHT),
    view: false,
    hold: false,
    on(names: string, fn: Handler): unknown {
      for (const name of names.split(" ")) (handlers[name] ??= []).push(fn);
      return map;
    },
    once(name: string, fn: Handler): unknown {
      (handlers[name] ??= []).push(fn);
      return map;
    },
    fire(name: string) {
      for (const fn of (handlers[name] ?? []).slice()) fn({});
    },
    finish() {
      const done = held;
      held = null;
      done?.();
    },
    getContainer: () => container,
    getZoom: () => (map.view ? map.zoom : undefined),
    getSize: () => map.size,
    // As Leaflet does: movestart, then (after any animation) zoomend, load on the first view, moveend.
    setView: jest.fn((at: unknown, z?: number, options?: { animate?: boolean }): unknown => {
      const first = !map.view;
      const changed = typeof z === "number" && z !== map.zoom;
      map.fire("movestart");
      if (changed) map.fire("zoomstart");
      const land = () => {
        map.view = true;
        center = asLatLng(at);
        if (typeof z === "number") map.zoom = z;
        if (first || changed) map.fire("zoomend");
        if (first) map.fire("load");
        map.fire("moveend");
      };
      if (map.hold && options?.animate && !first) held = land;
      else land();
      return map;
    }),
    fitBounds: jest.fn((): unknown => {
      const first = !map.view;
      map.fire("movestart");
      map.view = true;
      map.fire("zoomend");
      if (first) map.fire("load");
      map.fire("moveend");
      return map;
    }),
    panTo: jest.fn((): unknown => map),
    removeLayer(layer: FakeMarker) {
      const index = live.indexOf(layer);
      if (index >= 0) live.splice(index, 1);
      layer.element.remove();
    },
    project(at: unknown, z: number) {
      const [lat, lng] = asLatLng(at);
      const p = projectPoint(lat, lng, z);
      return point(p.x, p.y);
    },
    unproject(at: Point, z: number) {
      return unprojectPoint(at, z);
    },
    latLngToContainerPoint(at: unknown) {
      const [lat, lng] = asLatLng(at);
      const p = projectPoint(lat, lng, map.zoom);
      const c = projectPoint(center[0], center[1], map.zoom);
      return point(p.x - c.x + map.size.x / 2, p.y - c.y + map.size.y / 2);
    },
    latLngToLayerPoint(at: unknown) {
      return (map.latLngToContainerPoint as (a: unknown) => Point)(at);
    },
    containerPointToLatLng: () => ({ lat: 0, lng: 0 }),
  };
  const layer = () => ({ addTo: () => layer(), getBounds: () => null, _url: "" });
  const L = {
    map: () => map,
    point,
    control: { zoom: () => ({ addTo: () => null }) },
    tileLayer: (url: string) => ({ addTo: () => ({ _url: url }) }),
    polyline: layer,
    circle: layer,
    latLng: () => ({ toBounds: () => null }),
    latLngBounds: () => null,
    divIcon: (options: { html: string }) => options,
    marker(latlng: [number, number], options: FakeMarker["options"] & { keyboard?: boolean }) {
      const element = document.createElement("div");
      element.innerHTML = options.icon?.html ?? "";
      if (options.keyboard) element.tabIndex = 0;
      const marker: FakeMarker & { addTo: () => FakeMarker; on: (n: string, fn: Handler) => FakeMarker; getElement: () => HTMLElement } = {
        latlng,
        options,
        handlers: {},
        element,
        click: () => marker.handlers.click?.(),
        addTo: () => {
          live.push(marker);
          document.body.appendChild(element);
          return marker;
        },
        on: (name: string, fn: Handler) => {
          marker.handlers[name] = fn;
          return marker;
        },
        getElement: () => element,
      };
      return marker;
    },
  };
  const html = buildMapHtml(model);
  document.body.innerHTML = '<div id="route-banner"></div><div id="map"></div>';
  const script = html.slice(html.lastIndexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
  const posted: unknown[] = [];
  const win = window as unknown as Record<string, unknown>;
  win.L = L;
  win.ReactNativeWebView = { postMessage: (text: string) => posted.push(JSON.parse(text)) };
  // The page's script, as the WebView runs it, with a way to push a new model in.
  const run = new Function(`${script}\nreturn applyModel;`) as () => (model: MapModel) => void;
  const apply = run();
  return {
    markers: () => live,
    chips: () => live.filter((marker) => marker.element.querySelector(".pchip")),
    map,
    posted,
    apply,
  };
}

function modelFor(printers: PrinterPin[], padBottom = 0): MapModel {
  return printerMapModel({
    theme: "light",
    place: null,
    printers,
    routeColor: "#FFDE58",
    padBottom,
    recenterKey: 0,
    groups: pinGroupsByZoom(printers),
    fanInsetTop: 72,
  });
}

function fanned(page: Page) {
  return page.chips().filter((marker) => marker.element.querySelector(".is-fanned"));
}

function groupChips(page: Page) {
  return page.chips().filter((marker) => marker.element.querySelector(".is-group"));
}

function groupWith(page: Page, words: string) {
  return groupChips(page).find((marker) => marker.element.textContent?.includes(words));
}

describe("printer map pin groups, in the page", () => {
  it("draws one numbered pin for each overlapping set, said for a screen reader", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    const groups = groupChips(page);
    expect(groups).toHaveLength(3);
    const matina = groupWith(page, "from ₱3")!;
    expect(matina.element.querySelector(".pchip-count")?.textContent).toBe("3");
    expect(matina.element.getAttribute("aria-label")).toBe("3 shops here, from 3 pesos, double tap to zoom");
    // Two lone shops plus three groups: nine shops, five chips.
    expect(page.chips()).toHaveLength(5);
  });

  it("changes nothing when no pins overlap", () => {
    const page = loadPage(modelFor(LONE_SHOPS));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    expect(groupChips(page)).toHaveLength(0);
    expect(page.chips().map((marker) => marker.element.textContent)).toEqual(["₱9", "₱15"]);
  });

  it("a tap on a group that comes apart zooms in to where it does, and the shops stand alone there", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱18")!.click();
    const [, zoom] = page.map.setView.mock.calls.at(-1)!;
    expect(zoom).toBeGreaterThan(DEFAULT_ZOOM);
    expect(groupWith(page, "from ₱18")).toBeUndefined();
    const texts = page.chips().map((marker) => marker.element.textContent);
    expect(texts).toEqual(expect.arrayContaining(["₱18", "₱22"]));
    // Zooming is the client's own move: the map stops refitting itself.
    expect(page.posted).toContainEqual({ type: "moved" });
  });

  it("a tap on one building's shops zooms to its street and fans them out, each tappable, each with a line home", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱3")!.click();
    expect(page.map.setView.mock.calls.at(-1)![1]).toBe(FAN_ZOOM);
    const ring = fanned(page);
    expect(ring.map((marker) => marker.element.textContent).sort()).toEqual(["₱12", "₱3", "₱43.50"]);
    for (const marker of ring) {
      expect(marker.element.querySelector(".pfan-line")).not.toBeNull();
      expect(marker.element.querySelector(".pchip.is-fanned")).not.toBeNull();
      expect(marker.options.interactive).toBe(true);
    }
    // A fanned shop is picked as any pin is: its card opens.
    ring.find((marker) => marker.element.textContent === "₱12")!.click();
    expect(page.posted).toContainEqual({ type: "printer", id: "matina_c" });
    // Keyboard focus lands on the first shop the fan revealed.
    expect(document.activeElement).toBe(ring[0].element);
  });

  it("keeps the fan open while one of its shops is selected, and folds it on a tap elsewhere back to one pin at its spot, drawn selected", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱3")!.click();
    page.apply(modelFor(MAP_FIXTURE.map((row) => (row.id === "matina_c" ? { ...row, selected: true, name: "Test Shop C" } : row))));
    expect(fanned(page)).toHaveLength(3);
    expect(fanned(page).find((marker) => marker.element.textContent === "₱12")!.element.querySelector(".is-selected")).not.toBeNull();
    page.map.fire("click");
    expect(fanned(page)).toHaveLength(0);
    // Confirmation pass on #565: no displaced pins. The building is its group pin, at its spot, selected.
    const building = groupWith(page, "from ₱3")!;
    expect(building.element.querySelector(".pchip.is-group.is-selected")).not.toBeNull();
    expect(building.element.querySelector(".pfan")).toBeNull();
    expect(building.latlng[0]).toBeCloseTo(UM_MATINA.lat, 6);
    expect(building.element.getAttribute("aria-label")).toBe("3 shops here, from 3 pesos, Test Shop C selected, double tap to zoom");
    expect(page.chips().some((marker) => marker.element.querySelector(".pfan"))).toBe(false);
    building.click();
    expect(fanned(page)).toHaveLength(3);
  });

  // Confirmation pass on #565, case 1: the bottom inset grows to 435px under an open three-shop fan.
  it("folds an open fan when the bottom panel grows over it, and does not move it", () => {
    const page = loadPage(modelFor(MAP_FIXTURE, 200));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱3")!.click();
    expect(fanned(page)).toHaveLength(3);
    const moves = page.map.setView.mock.calls.length;
    page.apply(modelFor(MAP_FIXTURE, 435));
    expect(fanned(page)).toHaveLength(0);
    expect(groupWith(page, "from ₱3")).toBeDefined();
    expect(page.map.setView.mock.calls.length).toBe(moves);
    expect(page.posted.filter((message) => (message as { type: string }).type === "group")).toEqual([]);
  });

  // Confirmation pass on #565, case 2: a third shop arrives 43px north of an open two-shop fan.
  it("folds an open fan when a shop arrives under it", () => {
    const pair = [pin("a", UM_MATINA), pin("b", UM_MATINA, { label: "₱30", priceMinor: 3000 })];
    const page = loadPage(modelFor(pair));
    page.map.setView([UM_MATINA.lat, UM_MATINA.lng], FAN_ZOOM);
    groupWith(page, "from ₱20")!.click();
    expect(fanned(page)).toHaveLength(2);
    page.apply(modelFor([...pair, pin("c", { lat: UM_MATINA.lat + 0.00023, lng: UM_MATINA.lng }, { label: "₱40", priceMinor: 4000 })]));
    expect(fanned(page)).toHaveLength(0);
    expect(page.chips().map((marker) => marker.element.textContent)).toEqual(expect.arrayContaining(["₱40"]));
    expect(groupWith(page, "from ₱20")).toBeDefined();
  });

  it("folds an open fan when the map gets smaller than it", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱3")!.click();
    expect(fanned(page)).toHaveLength(3);
    // A phone turned on its side: the map is now shorter than the ring above its controls.
    page.map.size = point(360, 160);
    page.map.fire("resize");
    expect(fanned(page)).toHaveLength(0);
  });

  // Review of #565, finding 3.
  it("folds a fan on any zoom out, not only below the zoom it opened at", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱3")!.click();
    expect(fanned(page)).toHaveLength(3);
    page.map.setView([UM_MATINA.lat, UM_MATINA.lng], 19);
    expect(fanned(page)).toHaveLength(3);
    page.map.setView([UM_MATINA.lat, UM_MATINA.lng], 18);
    expect(fanned(page)).toHaveLength(0);
  });

  // Review of #565, finding 3: a second tap during the zoom fanned a different building offscreen.
  it("takes one group action per camera move: a tap while the map is still zooming is ignored", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    page.map.hold = true;
    groupWith(page, "from ₱3")!.click();
    const calls = page.map.setView.mock.calls.length;
    groupWith(page, "from ₱25")!.click();
    expect(page.map.setView.mock.calls.length).toBe(calls);
    // Nothing fans until its own move ends, and then only the first building.
    expect(fanned(page)).toHaveLength(0);
    page.map.finish();
    expect(fanned(page).map((marker) => marker.element.textContent).sort()).toEqual(["₱12", "₱3", "₱43.50"]);
  });

  // Review of #565, finding 1.
  it("lists the shops instead of fanning them when the ring cannot fit above the bottom panel", () => {
    const twelve = Array.from({ length: 12 }, (_, index) => pin(`twelve_${index}`, UM_BOLTON, { label: "₱43.50", priceMinor: 4350 }));
    const page = loadPage(modelFor(twelve, 260));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱43.50")!.click();
    expect(fanned(page)).toHaveLength(0);
    expect(page.posted).toContainEqual({ type: "group", ids: expect.arrayContaining(["twelve_0", "twelve_11"]) });
  });

  // Review of #565, finding 2: a third shop 43px north sat under the fanned chip.
  it("lists instead of fanning over a shop drawn nearby", () => {
    const north = UM_MATINA.lat + 0.00023;
    const pins = [
      pin("a", UM_MATINA),
      pin("b", UM_MATINA, { label: "₱30", priceMinor: 3000 }),
      pin("c", { lat: north, lng: UM_MATINA.lng }, { label: "₱40", priceMinor: 4000 }),
    ];
    const page = loadPage(modelFor(pins));
    page.map.setView([UM_MATINA.lat, UM_MATINA.lng], FAN_ZOOM);
    expect(page.chips().map((marker) => marker.element.textContent)).toContain("₱40");
    groupWith(page, "from ₱20")!.click();
    expect(fanned(page)).toHaveLength(0);
    expect(page.posted).toContainEqual({ type: "group", ids: ["a", "b"] });
  });

  it("a group of information-only pins is not a button", () => {
    const pins = [
      pin("a", UM_MATINA, { label: "Checking…", priceMinor: null, locationOnly: true }),
      pin("b", UM_MATINA, { label: "Checking…", priceMinor: null, locationOnly: true }),
    ];
    const page = loadPage(modelFor(pins));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    expect(groupChips(page)[0].options.interactive).toBe(false);
  });

  it("sets the count in ink on the grey and orange discs", () => {
    const html = buildMapHtml(modelFor(MAP_FIXTURE));
    expect(html).toContain(".pchip.is-group.is-closed .pchip-count, .pchip.is-group.is-home .pchip-count { color: #1a1a1a; }");
  });

  it("regroups on zoom, never on a pan", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    const before = page.chips().slice();
    page.map.fire("move");
    page.map.fire("moveend");
    // The very same markers: nothing was redrawn.
    expect(page.chips()).toEqual(before);
    for (const marker of before) expect(page.chips()).toContain(marker);
    // A zoom redraws only what changed: a lone shop's chip is the very same marker.
    const lone = before.find((marker) => marker.element.textContent === "₱9");
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM + 1);
    expect(page.chips()).toContain(lone);
    page.map.setView([7.07, 125.6], 3);
    expect(groupChips(page)).toHaveLength(1);
    expect(groupChips(page)[0].element.querySelector(".pchip-count")?.textContent).toBe(String(MAP_FIXTURE.length));
  });

  it("does not let a group be tapped while the map is still looking", () => {
    const model = { ...modelFor(MAP_FIXTURE), searching: true };
    const page = loadPage(model);
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    for (const marker of groupChips(page)) expect(marker.options.interactive).toBe(false);
  });
});
