import {
  boxesOverlap,
  chipSize,
  FAN_ZOOM,
  fanFits,
  fanLayout,
  groupsAtZoom,
  groupTap,
  pinGroupsByZoom,
  pinGroupsFor,
  projectPoint,
  targetSize,
  type PinGroup,
} from "@/lib/pinGroups";
import {
  BOLTON_SHOPS,
  UM_MATINA,
  DEFAULT_ZOOM,
  LONE_SHOPS,
  MAP_FIXTURE,
  MATINA_SHOPS,
  pin,
  scatteredPins,
  STREET_PAIR,
} from "@/test/pinGroupFixtures";

// Shops whose price pins sit on top of each other at the current zoom become
// one numbered pin (captain, 7 December 2026).

function ids(group: PinGroup, pins = MAP_FIXTURE): string[] {
  return group.members.map((index) => pins[index].id).sort();
}

function groupOf(groups: PinGroup[], id: string, pins = MAP_FIXTURE): PinGroup | undefined {
  return groups.find((group) => group.members.some((index) => pins[index].id === id));
}

describe("pin groups", () => {
  it("the fixture really overlaps at the default zoom: same building and same street", () => {
    const box = (index: number) => ({ ...projectPoint(MAP_FIXTURE[index].lat, MAP_FIXTURE[index].lng, DEFAULT_ZOOM), ...chipSize(MAP_FIXTURE[index]) });
    expect(boxesOverlap(box(0), box(1))).toBe(true);
    expect(boxesOverlap(box(5), box(6))).toBe(true);
    expect(boxesOverlap(box(0), box(7))).toBe(false);
  });

  it("groups the pins that overlap at the default zoom and leaves the rest alone", () => {
    const groups = groupsAtZoom(pinGroupsByZoom(MAP_FIXTURE), DEFAULT_ZOOM);
    expect(groups.map((group) => ids(group))).toEqual(
      expect.arrayContaining([
        ["matina_a", "matina_b", "matina_c"],
        ["bolton_a", "bolton_b"],
        ["street_a", "street_b"],
      ]),
    );
    expect(groups).toHaveLength(3);
    for (const lone of LONE_SHOPS) expect(groupOf(groups, lone.id)).toBeUndefined();
  });

  it("shows the count and the lowest price the pins already show, and says it", () => {
    const matina = groupOf(groupsAtZoom(pinGroupsByZoom(MAP_FIXTURE), DEFAULT_ZOOM), "matina_a")!;
    expect(matina.members).toHaveLength(3);
    expect(matina.label).toBe("from ₱3");
    expect(matina.closed).toBe(false);
    expect(matina.title).toBe("3 shops here, from 3 pesos, double tap to zoom");
  });

  it("reads a closed shop's price as nothing: the lowest open price wins", () => {
    const bolton = groupOf(groupsAtZoom(pinGroupsByZoom(MAP_FIXTURE), DEFAULT_ZOOM), "bolton_a")!;
    expect(bolton.label).toBe("from ₱25");
  });

  // Review of #565, finding 4: shops that cannot deliver were announced as closed.
  it("says what unavailable shops say, 'Not available' for a mix, and 'Closed' only when all are closed", () => {
    const tooFar = [
      pin("a", MATINA_SHOPS[0], { label: "Too far", priceMinor: null, open: false }),
      pin("b", MATINA_SHOPS[0], { label: "Too far", priceMinor: null, open: false }),
    ];
    expect(groupsAtZoom(pinGroupsByZoom(tooFar), DEFAULT_ZOOM)[0]).toMatchObject({
      label: "Too far",
      closed: true,
      title: "2 shops here, too far, double tap to zoom",
    });
    const mixed = [tooFar[0], pin("c", MATINA_SHOPS[0], { label: "Closed", priceMinor: null, open: false })];
    expect(groupsAtZoom(pinGroupsByZoom(mixed), DEFAULT_ZOOM)[0]).toMatchObject({
      label: "Not available",
      title: "2 shops here, not available, double tap to zoom",
    });
  });

  it("a group of information-only pins is no button", () => {
    const pins = [
      pin("a", MATINA_SHOPS[0], { label: "Checking…", priceMinor: null, locationOnly: true }),
      pin("b", MATINA_SHOPS[0], { label: "Checking…", priceMinor: null, locationOnly: true }),
    ];
    expect(groupsAtZoom(pinGroupsByZoom(pins), DEFAULT_ZOOM)[0]).toMatchObject({ tappable: false, title: "2 shops here, Checking…" });
  });

  it("does not regroup when a screen hands over the same pins again", () => {
    const first = pinGroupsFor(MAP_FIXTURE);
    expect(pinGroupsFor(MAP_FIXTURE.map((row) => ({ ...row })))).toBe(first);
    expect(pinGroupsFor(MAP_FIXTURE.map((row) => (row.id === "lone_east" ? { ...row, label: "₱16", priceMinor: 1600 } : row)))).not.toBe(first);
  });

  it("a group of closed shops reads closed", () => {
    const pins = [
      pin("a", MATINA_SHOPS[0], { label: "Closed", priceMinor: null, open: false }),
      pin("b", MATINA_SHOPS[0], { label: "Closed", priceMinor: null, open: false }),
    ];
    const [group] = groupsAtZoom(pinGroupsByZoom(pins), DEFAULT_ZOOM);
    expect(group).toMatchObject({ label: "Closed", closed: true, title: "2 shops here, all closed, double tap to zoom" });
  });

  it("a group with no priced shop shows the count without a price", () => {
    const pins = [
      pin("a", MATINA_SHOPS[0], { label: "Ask price", priceMinor: null, ask: true }),
      pin("b", MATINA_SHOPS[0], { label: "Finding price…", priceMinor: null }),
    ];
    const [group] = groupsAtZoom(pinGroupsByZoom(pins), DEFAULT_ZOOM);
    expect(group).toMatchObject({ label: "shops", closed: false, title: "2 shops here, double tap to zoom" });
    // A label every open member shares (the Deliver minimum, "Ask price") is still what they say.
    const minimum = [pin("a", MATINA_SHOPS[0], { label: "₱50 min", priceMinor: null }), pin("b", MATINA_SHOPS[0], { label: "₱50 min", priceMinor: null })];
    expect(groupsAtZoom(pinGroupsByZoom(minimum), DEFAULT_ZOOM)[0].label).toBe("₱50 min");
  });

  it("never swallows the selected shop into a group that zoom can split: its card is open", () => {
    const pins = MAP_FIXTURE.map((row) => (row.id === "street_a" ? { ...row, selected: true } : row));
    const groups = pinGroupsByZoom(pins);
    for (const zoom of [DEFAULT_ZOOM, 16, 18]) expect(groupOf(groupsAtZoom(groups, zoom), "street_a", pins)).toBeUndefined();
    // Its street neighbour stands on its own spot, never moved.
    expect(groupOf(groupsAtZoom(groups, DEFAULT_ZOOM), "street_b", pins)).toBeUndefined();
  });

  // Confirmation pass on #565: no displaced pins. A building holding the selected shop is one pin at its spot.
  it("keeps a building that holds the selected shop as one group pin at its spot, drawn selected, at every zoom", () => {
    const pins = MAP_FIXTURE.map((row) => (row.id === "matina_b" ? { ...row, selected: true, name: "Test Shop B" } : row));
    const groups = pinGroupsByZoom(pins);
    for (const zoom of [DEFAULT_ZOOM, 16, 18, 19]) {
      const building = groupOf(groupsAtZoom(groups, zoom), "matina_b", pins)!;
      expect(ids(building, pins)).toEqual(["matina_a", "matina_b", "matina_c"]);
      expect(building.selected).toBe(true);
      expect(building.split).toBeNull();
      expect(building).not.toHaveProperty("offset");
      expect(building.label).toBe("from ₱3");
      expect(building.title).toBe("3 shops here, from 3 pesos, Test Shop B selected, double tap to zoom");
      // Its fan is the same fan as when nothing is selected.
      expect(groups.fans[building.key]!.members.map((index) => pins[index].id).sort()).toEqual(["matina_a", "matina_b", "matina_c"]);
    }
    expect(groups).not.toHaveProperty("nudges");
  });

  it("an unavailable shop at the selected shop's spot is in its group pin, so its card can be reached", () => {
    const pins = [pin("a", UM_MATINA, { selected: true }), pin("greyed", UM_MATINA, { label: "Too far", priceMinor: null, open: false })];
    const groups = pinGroupsByZoom(pins);
    for (const zoom of [12, 18, 19]) {
      const [only] = groupsAtZoom(groups, zoom);
      expect(only.members).toEqual([0, 1]);
      expect(only.tappable).toBe(true);
    }
    expect(groups.fans["0-1"]).not.toBeNull();
  });

  // Confirmation pass on #565, case 3: a separate shop 48px south of two coincident shops, after a fold.
  it("draws a separate shop 48px south of a building holding the selected shop on its own spot, clear of the group pin", () => {
    const perPixel = (UM_MATINA.lat - 0.001 - UM_MATINA.lat) / (projectPoint(UM_MATINA.lat - 0.001, UM_MATINA.lng, 18).y - projectPoint(UM_MATINA.lat, UM_MATINA.lng, 18).y);
    const south = { lat: UM_MATINA.lat + 48 * perPixel, lng: UM_MATINA.lng };
    const pins = [
      pin("a", UM_MATINA, { selected: true }),
      pin("greyed", UM_MATINA, { label: "Too far", priceMinor: null, open: false }),
      pin("c", south, { label: "₱40", priceMinor: 4000 }),
    ];
    const drawn = groupsAtZoom(pinGroupsByZoom(pins), 18);
    expect(drawn.map((group) => group.members)).toEqual([[0, 1]]);
    const group = { ...projectPoint(drawn[0].lat, drawn[0].lng, 18), width: drawn[0].width, height: drawn[0].height };
    const lone = { ...projectPoint(south.lat, south.lng, 18), ...chipSize(pins[2]) };
    expect(Math.round(lone.y - group.y)).toBe(48);
    expect(boxesOverlap(group, lone, 0)).toBe(false);
  });

  it("changes nothing when no pins overlap", () => {
    const groups = pinGroupsByZoom(LONE_SHOPS);
    for (let zoom = 12; zoom <= 19; zoom += 1) expect(groupsAtZoom(groups, zoom)).toEqual([]);
  });

  it("is worked out per zoom: zooming in splits a street pair, never a building", () => {
    const groups = pinGroupsByZoom(MAP_FIXTURE);
    const street = groupOf(groupsAtZoom(groups, DEFAULT_ZOOM), "street_a")!;
    expect(street.split).toBeGreaterThan(DEFAULT_ZOOM);
    expect(groupOf(groupsAtZoom(groups, street.split!), "street_a")).toBeUndefined();
    const matina = groupOf(groupsAtZoom(groups, DEFAULT_ZOOM), "matina_a")!;
    expect(matina.split).toBeNull();
    expect(groupOf(groupsAtZoom(groups, 19), "matina_a")!.members).toHaveLength(3);
    // Zoomed far out, everything is one pin.
    expect(groupsAtZoom(groups, 3)).toHaveLength(1);
    expect(groupsAtZoom(groups, 3)[0].members).toHaveLength(MAP_FIXTURE.length);
  });

  it("groups nest: every group at a zoom is a union of the groups one zoom in", () => {
    const groups = pinGroupsByZoom(scatteredPins(120));
    for (let zoom = groups.lowZoom; zoom < groups.maxZoom; zoom += 1) {
      const inner = groupsAtZoom(groups, zoom + 1);
      for (const group of groupsAtZoom(groups, zoom)) {
        for (const child of inner) {
          const shared = child.members.filter((index) => group.members.includes(index));
          expect(shared.length === 0 || shared.length === child.members.length).toBe(true);
        }
      }
    }
  });

  it("leaves no two drawn pins overlapping at any zoom", () => {
    const pins = scatteredPins(200);
    const groups = pinGroupsByZoom(pins);
    for (const zoom of [12, 14, 16, 18]) {
      const drawn = groupsAtZoom(groups, zoom);
      const grouped = new Set(drawn.flatMap((group) => group.members));
      const boxes = [
        ...drawn.map((group) => ({ ...projectPoint(group.lat, group.lng, zoom), ...chipSize({ label: group.label }) })),
        ...pins.filter((_, index) => !grouped.has(index)).map((row) => ({ ...projectPoint(row.lat, row.lng, zoom), ...chipSize(row) })),
      ];
      for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) expect(boxesOverlap(boxes[i], boxes[j])).toBe(false);
    }
  });

  it("makes chips wider under large text, so they group sooner", () => {
    const pins = [pin("a", { lat: 7.09, lng: 125.6 }), pin("b", { lat: 7.09, lng: 125.6009 })];
    const plain = groupsAtZoom(pinGroupsByZoom(pins), 17);
    const large = groupsAtZoom(pinGroupsByZoom(pins, { textScale: 2 }), 17);
    expect(plain).toHaveLength(0);
    expect(large).toHaveLength(1);
  });

  it("fans a same-building group out so no two targets touch, each at least 44pt tall, clear of the spot", () => {
    const groups = pinGroupsByZoom(MAP_FIXTURE);
    const matina = groupOf(groupsAtZoom(groups, 19), "matina_a")!;
    const fan = groups.fans[matina.key]!;
    expect(fan.members.map((index) => MAP_FIXTURE[index].id).sort()).toEqual(["matina_a", "matina_b", "matina_c"]);
    const boxes = fan.offsets.map(([x, y], index) => ({ x, y, width: fan.targets[index][0], height: fan.targets[index][1] }));
    for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
    for (let i = 0; i < boxes.length; i += 1) {
      expect(boxesOverlap(boxes[i], { x: 0, y: 0, width: 12, height: 12 }, 0)).toBe(false);
      for (let j = i + 1; j < boxes.length; j += 1) expect(boxesOverlap(boxes[i], boxes[j], 0)).toBe(false);
    }
    // It fits a 360pt phone above a bottom panel.
    expect(fanFits(fan, { x: 180, y: 240 }, { width: 360, height: 560, padBottom: 220 })).toBe(true);
  });

  // Review of #565, finding 1: 100 shops at one point made a ring ±1,016px wide with overlapping targets.
  it("gives no fan when no ring a phone can show clears every target: those shops are listed", () => {
    const hundred = Array.from({ length: 100 }, (_, index) => pin(`dense_${index}`, MATINA_SHOPS[0], { label: "₱43.50", priceMinor: 4350 }));
    const groups = pinGroupsByZoom(hundred);
    const [group] = groupsAtZoom(groups, 19);
    expect(group.split).toBeNull();
    expect(groups.fans[group.key]).toBeNull();
    expect(fanLayout(Array.from({ length: 100 }, () => ({ width: 100, height: 36 })))).toBeNull();
  });

  it("does not fit twelve shops at 360pt above the bottom panel, with large text", () => {
    const twelve = Array.from({ length: 12 }, (_, index) => pin(`twelve_${index}`, MATINA_SHOPS[0], { label: "₱43.50", priceMinor: 4350 }));
    const groups = pinGroupsByZoom(twelve, { textScale: 1.3 });
    const fan = groups.fans[groupsAtZoom(groups, 19)[0].key];
    // Either no ring clears at all, or the one that does is too big for the visible map.
    expect(fan === null || !fanFits(fan, { x: 180, y: 250 }, { width: 360, height: 600, padBottom: 220 })).toBe(true);
  });

  // Review of #565, finding 2: a third shop 43px north of a two-shop address sat under the fanned chip.
  it("does not fit a fan that would cover a pin drawn nearby", () => {
    const pair = [pin("a", UM_MATINA), pin("b", UM_MATINA, { label: "₱30", priceMinor: 3000 })];
    const fan = fanLayout(pair.map((row) => chipSize(row)))!;
    const spot = { x: 180, y: 300 };
    const view = { width: 360, height: 740, padBottom: 200 };
    expect(fanFits(fan, spot, view)).toBe(true);
    const third = { x: 180, y: 300 - 43, ...targetSize(chipSize(pin("c", UM_MATINA))) };
    expect(fanFits(fan, spot, view, [third])).toBe(false);
  });

  it("a tap zooms to where the group splits, or (one building) to its street and fans out", () => {
    expect(groupTap({ split: 17 }, 14)).toEqual({ zoom: 17, fan: false });
    expect(groupTap({ split: null }, 14)).toEqual({ zoom: FAN_ZOOM, fan: true });
    expect(groupTap({ split: null }, 19)).toEqual({ zoom: 19, fan: true });
  });

  it("works out 200 pins quickly", () => {
    const pins = scatteredPins(200);
    pinGroupsByZoom(pins);
    const started = performance.now();
    for (let run = 0; run < 10; run += 1) pinGroupsByZoom(pins);
    const each = (performance.now() - started) / 10;
    // On this laptop's Node it is a few milliseconds; the budget leaves room for a slow phone.
    expect(each).toBeLessThan(50);
  });

  it("keeps the selected and the client's place out: only the pins given are grouped", () => {
    expect(BOLTON_SHOPS.every((row) => row.kind === "shop")).toBe(true);
    expect(pinGroupsByZoom([]).zooms[19]).toEqual([]);
    expect(pinGroupsByZoom([STREET_PAIR[0]]).zooms[19]).toEqual([]);
  });
});
