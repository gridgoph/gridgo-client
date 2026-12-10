import { buildMapHtml, parseMapMessage, printerMapModel, selectedPinPanOffset } from "@/lib/mapHtml";

const LOCATE_INSET = { width: 72, height: 72 };
const BASE = {
  mapWidth: 390,
  mapHeight: 680,
  padTop: 0,
  padBottom: 230,
  attributionHeight: 24,
  width: 96,
  height: 42,
  locateInset: LOCATE_INSET,
};

describe("selectedPinPanOffset", () => {
  it("leaves a pin untouched when it is already clear of the locate button, card and edges", () => {
    expect(selectedPinPanOffset({ ...BASE, x: 180, y: 220 })).toEqual({ dx: 0, dy: 0 });
  });

  it("pans a selected pin out from under the top-right my-location button", () => {
    const { dx, dy } = selectedPinPanOffset({ ...BASE, x: 340, y: 42 });
    const afterX = 340 - dx;
    const afterY = 42 - dy;
    const avoidsLocate =
      afterX + BASE.width / 2 <= BASE.mapWidth - LOCATE_INSET.width - 12 ||
      afterY - BASE.height / 2 >= LOCATE_INSET.height + 12;
    expect(avoidsLocate).toBe(true);
    expect(afterX + BASE.width / 2).toBeLessThanOrEqual(BASE.mapWidth - 12);
    expect(afterY + BASE.height / 2).toBeLessThanOrEqual(BASE.mapHeight - BASE.padBottom - BASE.attributionHeight - 12);
  });

  it("pans a selected pin clear of both the right edge and the bottom shop card", () => {
    const { dx, dy } = selectedPinPanOffset({ ...BASE, x: 372, y: 440 });
    expect(dx).toBeGreaterThan(0);
    expect(dy).toBeGreaterThan(0);
    const afterX = 372 - dx;
    const afterY = 440 - dy;
    expect(afterX + BASE.width / 2).toBeLessThanOrEqual(BASE.mapWidth - 12);
    expect(afterY + BASE.height / 2).toBeLessThanOrEqual(BASE.mapHeight - BASE.padBottom - BASE.attributionHeight - 12);
  });

  it("moves left instead of down when moving down would push the pin into the shop card", () => {
    const tight = { ...BASE, mapHeight: 380, padBottom: 230, attributionHeight: 24 };
    const { dx, dy } = selectedPinPanOffset({ ...tight, x: 325, y: 50 });
    const afterX = 325 - dx;
    const afterY = 50 - dy;
    expect(afterX + tight.width / 2).toBeLessThanOrEqual(tight.mapWidth - LOCATE_INSET.width - 12);
    expect(afterY + tight.height / 2).toBeLessThanOrEqual(tight.mapHeight - tight.padBottom - tight.attributionHeight - 12);
  });
});

describe("printerMapModel locate inset and map HTML", () => {
  const model = printerMapModel({
    theme: "light",
    place: { lat: 7.07, lng: 125.61, label: "Home" },
    printers: [],
    routeColor: "#FFDE58",
    padBottom: 140,
    recenterKey: 0,
    locateInset: LOCATE_INSET,
  });

  it("forwards locateInset into the map model and reserves top clearance in fitOptions", () => {
    expect(model.locateInset).toEqual(LOCATE_INSET);
    const html = buildMapHtml(model);
    expect(html).toContain("m.locateInset ? m.locateInset.height + 16 : 0");
    expect(html).toContain("ensureSelectedVisible(m)");
    // Never runs on user pan frames: only keyed by selection + panel geometry.
    expect(html).toContain("if (selectKey === clearedSelectKey) return;");
    // Printer maps signal ready right after Leaflet initializes without waiting for slow tiles.
    expect(html).toContain("if (MODEL.printers) notify({ type: 'ready' });");
    expect(parseMapMessage(JSON.stringify({ type: "ready" }))).toEqual({ type: "ready" });
  });
});
