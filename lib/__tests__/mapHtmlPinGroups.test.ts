/**
 * @jest-environment jsdom
 */
import { buildMapHtml, printerMapModel, type MapModel } from "@/lib/mapHtml";
import { FAN_ZOOM, pinGroupsByZoom, projectPoint } from "@/lib/pinGroups";
import type { PrinterPin } from "@/lib/printerMap";
import { DEFAULT_ZOOM, LONE_SHOPS, MAP_FIXTURE } from "@/test/pinGroupFixtures";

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

type Page = {
  markers: () => FakeMarker[];
  chips: () => FakeMarker[];
  map: {
    zoom: number;
    setView: jest.Mock;
    panTo: jest.Mock;
    fire: (name: string) => void;
  };
  posted: unknown[];
  apply: (model: MapModel) => void;
};

function loadPage(model: MapModel, zoom = DEFAULT_ZOOM): Page {
  const live: FakeMarker[] = [];
  const handlers: Record<string, Handler[]> = {};
  const container = document.createElement("div");
  type FakeMap = Page["map"] & Record<string, unknown>;
  const map: FakeMap = {
    zoom,
    view: false,
    on(names: string, fn: Handler): unknown {
      for (const name of names.split(" ")) (handlers[name] ??= []).push(fn);
      return map;
    },
    fire(name: string) {
      for (const fn of handlers[name] ?? []) fn({});
    },
    getContainer: () => container,
    getZoom: () => (map.view ? map.zoom : undefined),
    // As Leaflet does: the first view fires zoomend, then load.
    setView: jest.fn((_at: unknown, z?: number): unknown => {
      const first = !map.view;
      map.view = true;
      const changed = typeof z === "number" && z !== map.zoom;
      if (typeof z === "number") map.zoom = z;
      if (first || changed) map.fire("zoomend");
      if (first) map.fire("load");
      return map;
    }),
    fitBounds: jest.fn((): unknown => {
      const first = !map.view;
      map.view = true;
      map.fire("zoomend");
      if (first) map.fire("load");
      return map;
    }),
    panTo: jest.fn((): unknown => map),
    removeLayer(layer: FakeMarker) {
      const index = live.indexOf(layer);
      if (index >= 0) live.splice(index, 1);
    },
    latLngToLayerPoint([lat, lng]: [number, number]) {
      return projectPoint(lat, lng, map.zoom);
    },
    containerPointToLatLng: () => ({ lat: 0, lng: 0 }),
    once(name: string, fn: Handler): unknown {
      (handlers[name] ??= []).push(fn);
      return map;
    },
  };
  const layer = () => ({ addTo: () => layer(), getBounds: () => null, _url: "" });
  const L = {
    map: () => map,
    control: { zoom: () => ({ addTo: () => null }) },
    tileLayer: (url: string) => ({ addTo: () => ({ _url: url }) }),
    polyline: layer,
    circle: layer,
    latLng: () => ({ toBounds: () => null }),
    latLngBounds: () => null,
    divIcon: (options: { html: string }) => options,
    marker(latlng: [number, number], options: FakeMarker["options"]) {
      const element = document.createElement("div");
      element.innerHTML = options.icon?.html ?? "";
      const marker: FakeMarker & { addTo: () => FakeMarker; on: (n: string, fn: Handler) => FakeMarker; getElement: () => HTMLElement } = {
        latlng,
        options,
        handlers: {},
        element,
        click: () => marker.handlers.click?.(),
        addTo: () => {
          live.push(marker);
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

function modelFor(printers: PrinterPin[]): MapModel {
  return printerMapModel({
    theme: "light",
    place: null,
    printers,
    routeColor: "#FFDE58",
    padBottom: 0,
    recenterKey: 0,
    groups: pinGroupsByZoom(printers),
  });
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
    const fanned = page.chips().filter((marker) => marker.element.querySelector(".pfan"));
    expect(fanned.map((marker) => marker.element.textContent).sort()).toEqual(["₱12", "₱3", "₱43.50"]);
    for (const marker of fanned) {
      expect(marker.element.querySelector(".pfan-line")).not.toBeNull();
      expect(marker.element.querySelector(".pchip.is-fanned")).not.toBeNull();
      expect(marker.options.interactive).toBe(true);
    }
    // A fanned shop is picked as any pin is: its card opens.
    fanned.find((marker) => marker.element.textContent === "₱12")!.click();
    expect(page.posted).toContainEqual({ type: "printer", id: "matina_c" });
  });

  it("keeps the fan open while one of its shops is selected, and folds it on a tap elsewhere or zooming out", () => {
    const page = loadPage(modelFor(MAP_FIXTURE));
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    groupWith(page, "from ₱3")!.click();
    page.apply(modelFor(MAP_FIXTURE.map((row) => (row.id === "matina_c" ? { ...row, selected: true } : row))));
    const fanned = () => page.chips().filter((marker) => marker.element.querySelector(".pfan"));
    expect(fanned()).toHaveLength(3);
    expect(fanned().find((marker) => marker.element.textContent === "₱12")!.element.querySelector(".is-selected")).not.toBeNull();
    page.map.fire("click");
    expect(fanned()).toHaveLength(0);

    // Folded, the selected shop stands on its own: the group is the other two.
    groupWith(page, "from ₱3")!.click();
    expect(fanned()).toHaveLength(2);
    page.map.setView([7.07, 125.6], DEFAULT_ZOOM);
    expect(fanned()).toHaveLength(0);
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
