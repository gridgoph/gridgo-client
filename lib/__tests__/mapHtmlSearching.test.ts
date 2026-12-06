import { buildMapHtml, deliveryMapModel, printerMapModel } from "@/lib/mapHtml";
import { searchingTitle } from "@/lib/printerMap";

// gridgo-client#546: while the read for this place is out, the map says it
// is looking (rings from the place) and the sheet says so in words.
describe("printer map while looking for printers", () => {
  const base = {
    theme: "dark" as const,
    place: { lat: 7.07, lng: 125.61, label: "Home" },
    printers: [],
    routeColor: "#FFDE58",
    padBottom: 140,
    recenterKey: 0,
  };

  it("is off unless the host asks, and carries reduce motion", () => {
    expect(printerMapModel(base)).toMatchObject({ searching: false, reduceMotion: false });
    expect(printerMapModel({ ...base, searching: true, reduceMotion: true })).toMatchObject({ searching: true, reduceMotion: true });
  });

  it("spreads rings from the place with transform and opacity only, still under reduce motion", () => {
    const html = buildMapHtml(printerMapModel({ ...base, searching: true }));
    expect(html).toContain("class=\"psearch' + (m.reduceMotion ? ' is-still' : '')");
    expect(html).toMatch(/@keyframes psearch \{[^}]*transform: scale\(0\.12\); opacity: 0;/);
    expect(html).toContain(".psearch.is-still .psearch-ring { animation: none;");
    expect(html).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.psearch \.psearch-ring \{ animation: none;/);
  });

  it("dims the last read's printers and stops them being tapped", () => {
    const html = buildMapHtml(printerMapModel({ ...base, searching: true }));
    expect(html).toContain("(m.searching ? ' is-searching' : '')");
    expect(html).toContain("body.is-searching .pchip, body.is-searching .pring, body.is-searching .parea { opacity: 0.4; pointer-events: none; }");
    expect(html).toContain("interactive: !p.locationOnly && !m.searching");
  });
});

describe("searchingTitle", () => {
  it("says what it is looking for, never a count", () => {
    expect(searchingTitle("pickup", false)).toBe("Looking for printers near you…");
    expect(searchingTitle("delivery", false)).toBe("Looking for printers that deliver to you…");
    expect(searchingTitle("pickup", true, "A3 and plans")).toBe("Looking for shops that print A3 and plans…");
  });
});

// UX review of #547: under reduced motion the answer's camera move is one step, not a pan.
it("moves the printer map's camera without animation under reduced motion", () => {
  const html = buildMapHtml(deliveryMapModel({ theme: "light", pickup: null, dropoff: null, rider: null, stale: false, route: [], routed: false, routeColor: "#FFDE58", pickupLabel: "" }));
  expect(html).toContain("animate: !m.reduceMotion");
});
