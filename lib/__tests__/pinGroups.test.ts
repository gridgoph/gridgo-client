import {
  boxesOverlap,
  chipSize,
  FAN_ZOOM,
  fanOffsets,
  groupsAtZoom,
  groupTap,
  pinGroupsByZoom,
  projectPoint,
  type PinGroup,
} from "@/lib/pinGroups";
import {
  BOLTON_SHOPS,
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

  it("never swallows the selected shop: its card is open", () => {
    const pins = MAP_FIXTURE.map((row) => (row.id === "matina_b" ? { ...row, selected: true } : row));
    const groups = groupsAtZoom(pinGroupsByZoom(pins), DEFAULT_ZOOM);
    expect(ids(groupOf(groups, "matina_a", pins)!, pins)).toEqual(["matina_a", "matina_c"]);
    expect(groupOf(groups, "matina_b", pins)).toBeUndefined();
    // The lowest price left is the group's.
    expect(groupOf(groups, "matina_a", pins)!.label).toBe("from ₱12");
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

  it("fans a same-building group out so no two pins touch, each at least 44pt tall, clear of the spot", () => {
    const groups = pinGroupsByZoom(MAP_FIXTURE);
    const matina = groupOf(groupsAtZoom(groups, 19), "matina_a")!;
    const offsets = groups.fans[matina.key];
    expect(offsets).toHaveLength(3);
    const boxes = offsets.map(([x, y], index) => ({ x, y, width: chipSize(MAP_FIXTURE[matina.members[index]]).width, height: 44 }));
    for (let i = 0; i < boxes.length; i += 1) {
      expect(boxesOverlap(boxes[i], { x: 0, y: 0, width: 12, height: 12 })).toBe(false);
      for (let j = i + 1; j < boxes.length; j += 1) expect(boxesOverlap(boxes[i], boxes[j])).toBe(false);
    }
    // A big building still fans clear.
    const twelve = fanOffsets(Array.from({ length: 12 }, () => ({ width: 90, height: 36 })));
    for (let i = 0; i < 12; i += 1) for (let j = i + 1; j < 12; j += 1) {
      expect(boxesOverlap({ x: twelve[i][0], y: twelve[i][1], width: 90, height: 44 }, { x: twelve[j][0], y: twelve[j][1], width: 90, height: 44 })).toBe(false);
    }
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
