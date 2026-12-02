import { buildMapHtml, parseMapMessage, printerMapModel } from "@/lib/mapHtml";

// gridgo-client#499: a long press on the Express printer map moves where the
// printers are found from. The page posts the spot; nothing else uses it.
describe("printer map long press", () => {
  const base = {
    theme: "light" as const,
    place: { lat: 7.07, lng: 125.61, label: "Home" },
    printers: [],
    routeColor: "#FFDE58",
    padBottom: 140,
    recenterKey: 0,
  };

  it("reads a long press posted by the page, and nothing malformed", () => {
    expect(parseMapMessage(JSON.stringify({ type: "longpress", lat: 7.07, lng: 125.61 }))).toEqual({
      type: "longpress",
      lat: 7.07,
      lng: 125.61,
    });
    expect(parseMapMessage(JSON.stringify({ type: "longpress", lat: "7", lng: 125 }))).toBeNull();
    expect(parseMapMessage(JSON.stringify({ type: "longpress", lat: null, lng: 125 }))).toBeNull();
  });

  it("is off unless the host asks, and carries the spot waiting for 'Use this spot?'", () => {
    expect(printerMapModel(base)).toMatchObject({ longPress: false, pending: null });
    expect(printerMapModel({ ...base, longPress: true, pending: { lat: 7.08, lng: 125.62 } })).toMatchObject({
      longPress: true,
      pending: { lat: 7.08, lng: 125.62 },
    });
  });

  it("binds the press in the page, skips printer chips, and cancels on a pan", () => {
    const html = buildMapHtml(printerMapModel({ ...base, longPress: true }));
    expect(html).toContain("type: 'longpress'");
    expect(html).toContain("closest('.leaflet-marker-icon, .leaflet-control')");
    expect(html).toContain("map.on('movestart zoomstart', cancelPress)");
    expect(html).toContain("-webkit-touch-callout: none");
  });
});
