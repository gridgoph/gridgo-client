/**
 * Map pins that would sit on top of each other become one numbered pin
 * ("3 · from ₱3"); a tap zooms in until they come apart, and shops that never
 * come apart (one building) fan out round their spot.
 *
 * Pure: no React Native, no DOM, no Leaflet. It is shared map logic for every
 * GRIDGO map that draws price chips: the client's Express shop map uses it
 * today, and the rider app and the dashboards can import this one file.
 *
 * Grouping is by on-screen overlap. In Web Mercator two points' pixel distance
 * depends on the zoom alone, not on where the map is panned, so the groups for
 * every whole zoom (Leaflet's `zoomSnap` is 1) are worked out once per set of
 * pins and a pan never regroups anything. They are built from the deepest zoom
 * outwards, merging only, so groups nest: zooming in only ever splits one.
 */

/** What a pin needs for grouping: where it is, what its chip says, whether it can be grouped. */
export type GroupablePin = {
  id: string;
  lat: number;
  lng: number;
  /** The chip's own text ("₱43.50", "Closed", "Ask price"). */
  label: string;
  open: boolean;
  /** The price the chip already shows, in minor units; null when it shows none. */
  priceMinor?: number | null;
  /** The pin whose card is open: never grouped, so it stays where the client tapped it. */
  selected?: boolean;
  /** The smaller, quieter "Ask price" chip. */
  ask?: boolean;
  kind?: string;
};

export type PinGroup = {
  /** Stable for the same members: their indices, sorted, joined. */
  key: string;
  /** Indices into the pins array. */
  members: number[];
  /** Where the numbered pin stands: the members' centre. */
  lat: number;
  lng: number;
  /** "from ₱3", "Closed", a label every member shares, or "shops". */
  label: string;
  /** No member is open. */
  closed: boolean;
  /** Every member is a home printer. */
  home: boolean;
  /** Spoken: "3 shops here, from 3 pesos, double tap to zoom". */
  title: string;
  /** The first deeper zoom at which this group splits; null when it never does (one building). */
  split: number | null;
};

export type PinGroups = {
  /** The deepest zoom worked out (the map's own limit). */
  maxZoom: number;
  /** Below this zoom every pin is in one group, so the groups at `lowZoom` stand for those zooms too. */
  lowZoom: number;
  /** Groups of two or more for each zoom from `lowZoom` to `maxZoom`. A pin in none is drawn on its own. */
  zooms: Record<number, PinGroup[]>;
  /** For each group that never splits: each member's offset in px from the group's centre, member order. */
  fans: Record<string, [number, number][]>;
};

export type PinGroupOptions = {
  /** The map's deepest zoom; OSM tiles stop at 19. */
  maxZoom?: number;
  /** The phone's text scale: a larger font makes every chip wider. */
  textScale?: number;
};

/** The deepest zoom the map draws tiles for. */
export const PIN_GROUP_MAX_ZOOM = 19;
/** Where a tap on a group that never splits takes the map before fanning it out: a building's own street. */
export const FAN_ZOOM = 18;
/** Space kept between two chips, px. */
const GAP = 4;
const CHIP_HEIGHT = 36;
const ASK_HEIGHT = 28;
/** The smallest tappable target. */
const TOUCH = 44;

/** Rough advance of one character of the chip's 15px bold label, px. */
function textWidth(text: string, size: number, scale: number): number {
  let em = 0;
  for (const char of text) em += char === "." || char === "," || char === " " ? 0.3 : char === "…" ? 0.9 : 0.6;
  return em * size * scale;
}

/** A chip's box, px: the pill in `lib/mapHtml.ts` (`.pchip`), drawn centred on its point. */
export function chipSize(pin: Pick<GroupablePin, "label" | "ask">, scale = 1): { width: number; height: number } {
  if (pin.ask) return { width: 2 + 22 + (pin.label ? 4 + textWidth(pin.label, 12, scale) : 0) + 9, height: ASK_HEIGHT };
  return { width: 3 + 30 + (pin.label ? 6 + textWidth(pin.label, 15, scale) : 0) + 12, height: CHIP_HEIGHT };
}

/** Web Mercator, 256px tiles: where a point lands at a zoom, the same numbers Leaflet uses. */
export function projectPoint(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

type Box = { x: number; y: number; width: number; height: number };

/** Two chips centred on their points touch, or come closer than `GAP`. */
export function boxesOverlap(a: Box, b: Box): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + GAP && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + GAP;
}

/** "₱43.50" → "43.50 pesos", for a screen reader. */
function spokenPrice(label: string): string {
  return `${label.replace(/₱\s*/, "").trim()} pesos`;
}

/** What a group says, from what its members already say: nothing is priced afresh. */
export function groupFace(pins: GroupablePin[], members: number[]): { label: string; closed: boolean; home: boolean; title: string } {
  const rows = members.map((index) => pins[index]);
  const open = rows.filter((pin) => pin.open);
  const priced = open.filter((pin) => typeof pin.priceMinor === "number" && Number.isFinite(pin.priceMinor));
  const cheapest = priced.reduce<GroupablePin | null>(
    (best, pin) => (best == null || (pin.priceMinor as number) < (best.priceMinor as number) ? pin : best),
    null,
  );
  const closed = open.length === 0;
  const shared = open.length > 0 && open.every((pin) => pin.label && pin.label === open[0].label) ? open[0].label : null;
  const label = cheapest ? `from ${cheapest.label}` : closed ? "Closed" : (shared ?? "shops");
  const said = cheapest ? `from ${spokenPrice(cheapest.label)}` : closed ? "all closed" : shared;
  const count = rows.length;
  return {
    label,
    closed,
    home: rows.every((pin) => pin.kind === "home"),
    title: [`${count} shops here`, said, "double tap to zoom"].filter(Boolean).join(", "),
  };
}

type Cluster = { members: number[]; lat: number; lng: number; width: number; height: number; x: number; y: number };

function groupBox(pins: GroupablePin[], members: number[], scale: number): { width: number; height: number } {
  if (members.length === 1) return chipSize(pins[members[0]], scale);
  // The count sits in the icon disc, so a group is a chip with the group's own words.
  return chipSize({ label: groupFace(pins, members).label }, scale);
}

/** Merge every pair of clusters whose chips overlap at this zoom, until none do. */
function mergeAt(pins: GroupablePin[], clusters: Cluster[], zoom: number, scale: number): Cluster[] {
  let live = clusters;
  for (const cluster of live) Object.assign(cluster, projectPoint(cluster.lat, cluster.lng, zoom));
  for (let pass = 0; pass < 20; pass += 1) {
    let merged = false;
    live.sort((a, b) => a.x - b.x);
    const widest = live.reduce((max, cluster) => Math.max(max, cluster.width), 0);
    const gone = new Set<Cluster>();
    for (let i = 0; i < live.length; i += 1) {
      const a = live[i];
      if (gone.has(a)) continue;
      for (let j = i + 1; j < live.length; j += 1) {
        const b = live[j];
        if (b.x - a.x >= (a.width + widest) / 2 + GAP) break;
        if (gone.has(b) || !boxesOverlap(a, b)) continue;
        const count = a.members.length + b.members.length;
        a.lat = (a.lat * a.members.length + b.lat * b.members.length) / count;
        a.lng = (a.lng * a.members.length + b.lng * b.members.length) / count;
        a.members = a.members.concat(b.members);
        Object.assign(a, groupBox(pins, a.members, scale), projectPoint(a.lat, a.lng, zoom));
        gone.add(b);
        merged = true;
      }
    }
    live = live.filter((cluster) => !gone.has(cluster));
    if (!merged) break;
  }
  return live;
}

/**
 * Where each member of a group that never splits goes when it fans out: a
 * ring round the group's centre, grown until no chip touches another or
 * covers the centre, so each one can be tapped.
 */
export function fanOffsets(sizes: { width: number; height: number }[]): [number, number][] {
  const count = sizes.length;
  const tall = sizes.map((size) => ({ width: size.width, height: Math.max(size.height, TOUCH) }));
  for (let radius = 40; ; radius += 6) {
    const spots = tall.map((size, index) => {
      // From the top, clockwise; the ring is wider than tall because chips are.
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
      return { x: Math.cos(angle) * radius * 1.6, y: Math.sin(angle) * radius, ...size };
    });
    const clear = spots.every(
      (spot, index) =>
        !boxesOverlap(spot, { x: 0, y: 0, width: 12, height: 12 }) &&
        spots.slice(index + 1).every((other) => !boxesOverlap(spot, other)),
    );
    if (clear || radius > 600) return spots.map((spot) => [Math.round(spot.x), Math.round(spot.y)]);
  }
}

/**
 * The groups for every zoom. The selected pin is left out, so it is never
 * swallowed into a group while its card is open.
 */
export function pinGroupsByZoom(pins: GroupablePin[], options: PinGroupOptions = {}): PinGroups {
  const maxZoom = options.maxZoom ?? PIN_GROUP_MAX_ZOOM;
  const scale = options.textScale != null && Number.isFinite(options.textScale) ? Math.max(1, options.textScale) : 1;
  const zooms: Record<number, PinGroup[]> = {};
  const fans: Record<string, [number, number][]> = {};
  let clusters: Cluster[] = [];
  pins.forEach((pin, index) => {
    if (pin.selected || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) return;
    clusters.push({ members: [index], lat: pin.lat, lng: pin.lng, x: 0, y: 0, ...chipSize(pin, scale) });
  });
  let deeper = new Map<string, PinGroup>();
  let lowZoom = maxZoom;
  for (let zoom = maxZoom; zoom >= 0; zoom -= 1) {
    clusters = mergeAt(pins, clusters, zoom, scale);
    const here = new Map<string, PinGroup>();
    for (const cluster of clusters) {
      if (cluster.members.length < 2) continue;
      const members = cluster.members.slice().sort((a, b) => a - b);
      const key = members.join("-");
      const same = deeper.get(key);
      const group: PinGroup = {
        key,
        members,
        lat: cluster.lat,
        lng: cluster.lng,
        ...groupFace(pins, members),
        split: zoom === maxZoom ? null : same ? same.split : zoom + 1,
      };
      if (group.split == null && !fans[key]) fans[key] = fanOffsets(members.map((index) => chipSize(pins[index], scale)));
      here.set(key, group);
    }
    zooms[zoom] = [...here.values()];
    deeper = here;
    lowZoom = zoom;
    if (clusters.length <= 1) break;
  }
  return { maxZoom, lowZoom, zooms, fans };
}

/** The groups to draw at a zoom, clamped to the zooms worked out. */
export function groupsAtZoom(groups: PinGroups, zoom: number): PinGroup[] {
  const at = Math.min(groups.maxZoom, Math.max(groups.lowZoom, Math.round(zoom)));
  return groups.zooms[at] ?? [];
}

/** What a tap on a group does: zoom to where it splits, or (one building) zoom to its street and fan it out. */
export function groupTap(group: Pick<PinGroup, "split">, zoom: number): { zoom: number; fan: boolean } {
  if (group.split != null) return { zoom: Math.max(group.split, Math.round(zoom) + 1), fan: false };
  return { zoom: Math.max(FAN_ZOOM, Math.round(zoom)), fan: true };
}
