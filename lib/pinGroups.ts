/**
 * Map pins that would sit on top of each other become one numbered pin
 * ("3 · from ₱3"); a tap zooms in until they come apart, and shops that never
 * come apart (one building) fan out round their spot, or are listed when a
 * fan would not fit on the screen.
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
 *
 * The selected pin is never grouped. Whatever would sit under it (the other
 * shops in its building, a greyed shop next door) is drawn just below it with
 * a line back to its spot, so every shop stays reachable.
 */

/** What a pin needs for grouping: where it is, what its chip says, whether it can be grouped. */
export type GroupablePin = {
  id: string;
  lat: number;
  lng: number;
  /** The chip's own text ("₱43.50", "Closed", "Too far", "Ask price"). A closed pin always says "Closed". */
  label: string;
  open: boolean;
  /** The price the chip already shows, in minor units; null when it shows none. */
  priceMinor?: number | null;
  /** The pin whose card is open: never grouped, so it stays where the client tapped it. */
  selected?: boolean;
  /** The smaller, quieter "Ask price" chip. */
  ask?: boolean;
  kind?: string;
  /** Information only (a printer before a place is set): cannot be opened, so a group of only these is no button. */
  locationOnly?: boolean;
};

/** A pixel offset from a point, at the zoom it was worked out for. */
export type Offset = [number, number];

export type PinGroup = {
  /** Stable for the same members: their indices, sorted, joined. */
  key: string;
  /** Indices into the pins array. */
  members: number[];
  /** Where the numbered pin stands: the members' centre. */
  lat: number;
  lng: number;
  /** "from ₱3", "Closed", a label every member shares, "Not available", or "shops". */
  label: string;
  /** No member is open: the chip is greyed. */
  closed: boolean;
  /** Every member is a home printer. */
  home: boolean;
  /** At least one member can be opened; a group of information-only pins is not a button. */
  tappable: boolean;
  /** Spoken: "3 shops here, from 3 pesos, double tap to zoom". */
  title: string;
  /** The first deeper zoom at which this group splits; null when it never does (one building). */
  split: number | null;
  /** The chip's size, px. */
  width: number;
  height: number;
  /** Drawn this far from its own centre, below the selected pin it would otherwise sit under. */
  offset?: Offset;
};

/** A same-building group spread round its spot. */
export type PinFan = {
  /** Pin indices, in ring order. Includes the selected pin when it is in the same building. */
  members: number[];
  /** Each member's chip centre from the spot, px. */
  offsets: Offset[];
  /** Each member's tap target, px (the chip plus its 44px hit area). */
  targets: [number, number][];
  /** The ring's whole extent from the spot, px: [left, top, right, bottom]. */
  box: [number, number, number, number];
};

export type PinGroups = {
  /** The deepest zoom worked out (the map's own limit). */
  maxZoom: number;
  /** Below this zoom the groups at `lowZoom` stand for those zooms too. */
  lowZoom: number;
  /** Groups of two or more (and the selected pin's neighbours) for each zoom from `lowZoom` to `maxZoom`. */
  zooms: Record<number, PinGroup[]>;
  /** A lone pin that would sit under the selected pin, moved below it: zoom → pin index → offset. */
  nudges: Record<number, Record<number, Offset>>;
  /**
   * For each group that never splits: its fan, or null when no ring clears
   * every target (too many shops for a phone). The map lists those instead.
   */
  fans: Record<string, PinFan | null>;
  /** Every pin's chip size, px, for checking what a fan would cover. */
  sizes: [number, number][];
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
/** The smallest tappable target, and the reach of a chip's hit area beyond its pill. */
export const TOUCH = 44;
const HIT_SLOP = 4;
/** A ring wider than this cannot fit a phone: list the shops instead. */
const MAX_FAN_RADIUS = 240;

/** Rough advance of one character of the chip's bold label, px. */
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

/** A chip's tap target: the pill grown by its hit area, never under 44px tall. */
export function targetSize(size: { width: number; height: number }): { width: number; height: number } {
  return { width: size.width + 2 * HIT_SLOP, height: Math.max(TOUCH, size.height + 2 * HIT_SLOP) };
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

/** Two boxes centred on their points touch, or come closer than `gap`. */
export function boxesOverlap(a: Box, b: Box, gap = GAP): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap;
}

/** "₱43.50" → "43.50 pesos", for a screen reader. */
function spokenPrice(label: string): string {
  return `${label.replace(/₱\s*/, "").trim()} pesos`;
}

const CLOSED = "Closed";
const NOT_AVAILABLE = "Not available";

/**
 * What a group says, from what its members already say: nothing is priced
 * afresh. "Closed" only when every shop in it is closed; shops that cannot
 * take the order say what their own pins say ("Too far"), and a mix says
 * "Not available".
 */
export function groupFace(
  pins: GroupablePin[],
  members: number[],
): { label: string; closed: boolean; home: boolean; tappable: boolean; title: string } {
  const rows = members.map((index) => pins[index]);
  const open = rows.filter((pin) => pin.open);
  const priced = open.filter((pin) => typeof pin.priceMinor === "number" && Number.isFinite(pin.priceMinor));
  const cheapest = priced.reduce<GroupablePin | null>(
    (best, pin) => (best == null || (pin.priceMinor as number) < (best.priceMinor as number) ? pin : best),
    null,
  );
  const shared = (list: GroupablePin[]) => (list.length > 0 && list.every((pin) => pin.label && pin.label === list[0].label) ? list[0].label : null);
  const closed = open.length === 0;
  let label: string;
  let said: string | null;
  if (cheapest) {
    label = `from ${cheapest.label}`;
    said = `from ${spokenPrice(cheapest.label)}`;
  } else if (!closed) {
    label = shared(open) ?? "shops";
    said = shared(open);
  } else {
    label = shared(rows) ?? NOT_AVAILABLE;
    said = label === CLOSED ? "all closed" : label.toLowerCase();
  }
  const tappable = rows.some((pin) => !pin.locationOnly);
  return {
    label,
    closed,
    home: rows.every((pin) => pin.kind === "home"),
    tappable,
    title: [`${rows.length} shops here`, said, tappable ? "double tap to zoom" : null].filter(Boolean).join(", "),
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
  for (let pass = 0; pass < 50; pass += 1) {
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
 * ring round the spot, grown until no tap target touches another or covers
 * the spot. Null when that takes a ring wider than a phone: list them instead.
 */
export function fanLayout(sizes: { width: number; height: number }[]): Pick<PinFan, "offsets" | "targets" | "box"> | null {
  const count = sizes.length;
  const targets = sizes.map(targetSize);
  for (let radius = 40; radius <= MAX_FAN_RADIUS; radius += 6) {
    const spots = targets.map((size, index) => {
      // From the top, clockwise; the ring is wider than tall because chips are.
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
      return { x: Math.round(Math.cos(angle) * radius * 1.6), y: Math.round(Math.sin(angle) * radius), ...size };
    });
    const clear = spots.every(
      (spot, index) =>
        !boxesOverlap(spot, { x: 0, y: 0, width: 12, height: 12 }, 0) &&
        spots.slice(index + 1).every((other) => !boxesOverlap(spot, other, 0)),
    );
    if (!clear) continue;
    const box: [number, number, number, number] = [
      Math.min(...spots.map((spot) => spot.x - spot.width / 2)),
      Math.min(...spots.map((spot) => spot.y - spot.height / 2)),
      Math.max(...spots.map((spot) => spot.x + spot.width / 2)),
      Math.max(...spots.map((spot) => spot.y + spot.height / 2)),
    ];
    return {
      offsets: spots.map((spot) => [spot.x, spot.y]),
      targets: targets.map((size) => [Math.round(size.width), Math.round(size.height)]),
      box: box.map(Math.round) as [number, number, number, number],
    };
  }
  return null;
}

/** Below the selected chip, a gap apart: where its neighbour is drawn instead of underneath it. */
function besideOffset(selected: Box, own: { x: number; y: number }, size: { height: number }): Offset {
  const y = selected.y + selected.height / 2 + HIT_SLOP + GAP + Math.max(size.height, TOUCH - 2 * HIT_SLOP) / 2 + HIT_SLOP;
  return [Math.round(selected.x - own.x), Math.round(y - own.y)];
}

/**
 * The groups for every zoom. The selected pin is left out, so it is never
 * swallowed into a group while its card is open, and what would sit under it
 * is moved just below it.
 */
export function pinGroupsByZoom(pins: GroupablePin[], options: PinGroupOptions = {}): PinGroups {
  const maxZoom = options.maxZoom ?? PIN_GROUP_MAX_ZOOM;
  const scale = options.textScale != null && Number.isFinite(options.textScale) ? Math.max(1, options.textScale) : 1;
  const zooms: Record<number, PinGroup[]> = {};
  const nudges: Record<number, Record<number, Offset>> = {};
  const fans: Record<string, PinFan | null> = {};
  const sizes = pins.map((pin) => {
    const size = chipSize(pin, scale);
    return [Math.round(size.width), Math.round(size.height)] as [number, number];
  });
  const selectedIndex = pins.findIndex((pin) => pin.selected && Number.isFinite(pin.lat) && Number.isFinite(pin.lng));
  const fanFor = (key: string, members: number[]) => {
    if (key in fans) return;
    const layout = fanLayout(members.map((index) => chipSize(pins[index], scale)));
    fans[key] = layout ? { members, ...layout } : null;
  };
  let clusters: Cluster[] = [];
  pins.forEach((pin, index) => {
    if (index === selectedIndex || pin.selected || !Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) return;
    clusters.push({ members: [index], lat: pin.lat, lng: pin.lng, x: 0, y: 0, ...chipSize(pin, scale) });
  });
  let deeper = new Map<string, PinGroup>();
  let lowZoom = maxZoom;
  for (let zoom = maxZoom; zoom >= 0; zoom -= 1) {
    clusters = mergeAt(pins, clusters, zoom, scale);
    const here = new Map<string, PinGroup>();
    const drawn: PinGroup[] = [];
    const selected = selectedIndex >= 0
      ? { ...projectPoint(pins[selectedIndex].lat, pins[selectedIndex].lng, zoom), ...chipSize(pins[selectedIndex], scale) }
      : null;
    // Clusters the selected chip would cover: drawn together just below it.
    const under = selected ? clusters.filter((cluster) => boxesOverlap(cluster, selected)) : [];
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
        ...groupBox(pins, members, scale),
        split: zoom === maxZoom ? null : same ? same.split : zoom + 1,
      };
      here.set(key, group);
      if (!under.includes(cluster)) drawn.push(group);
      if (group.split == null) fanFor(key, members);
    }
    if (selected && under.length) {
      const members = under.flatMap((cluster) => cluster.members).sort((a, b) => a - b);
      const lat = members.reduce((sum, index) => sum + pins[index].lat, 0) / members.length;
      const lng = members.reduce((sum, index) => sum + pins[index].lng, 0) / members.length;
      const own = projectPoint(lat, lng, zoom);
      if (members.length === 1) {
        nudges[zoom] = { [members[0]]: besideOffset(selected, own, chipSize(pins[members[0]], scale)) };
      } else {
        // Its key carries the selected pin: a tap that fans it spreads the whole building, the selected shop too.
        const key = `${members.join("-")}+${selectedIndex}`;
        const same = deeper.get(key);
        const size = groupBox(pins, members, scale);
        const group: PinGroup = {
          key,
          members,
          lat,
          lng,
          ...groupFace(pins, members),
          ...size,
          split: zoom === maxZoom ? null : same ? same.split : zoom + 1,
          offset: besideOffset(selected, own, size),
        };
        here.set(key, group);
        drawn.push(group);
        if (group.split == null) fanFor(key, [selectedIndex, ...members]);
      }
    }
    zooms[zoom] = drawn;
    deeper = here;
    lowZoom = zoom;
    if (clusters.length <= 1 && !selected) break;
    if (zoom === 0) break;
  }
  return { maxZoom, lowZoom, zooms, nudges, fans, sizes };
}

/** The zoom whose groups stand for a map zoom, clamped to the zooms worked out. */
export function groupZoom(groups: Pick<PinGroups, "maxZoom" | "lowZoom">, zoom: number): number {
  return Math.min(groups.maxZoom, Math.max(groups.lowZoom, Math.round(zoom)));
}

/** The groups to draw at a zoom. */
export function groupsAtZoom(groups: PinGroups, zoom: number): PinGroup[] {
  return groups.zooms[groupZoom(groups, zoom)] ?? [];
}

/** What a tap on a group does: zoom to where it splits, or (one building) zoom to its street and fan it out. */
export function groupTap(group: Pick<PinGroup, "split">, zoom: number): { zoom: number; fan: boolean } {
  if (group.split != null) return { zoom: Math.max(group.split, Math.round(zoom) + 1), fan: false };
  return { zoom: Math.max(FAN_ZOOM, Math.round(zoom)), fan: true };
}

/**
 * Whether a fan fits where the map shows it: every target inside the visible
 * map (the screen less the bottom panel, `margin` in from each edge) and clear
 * of every other pin drawn there. Positions are container pixels.
 */
export function fanFits(
  fan: Pick<PinFan, "offsets" | "targets">,
  spot: { x: number; y: number },
  view: { width: number; height: number; padTop?: number; padBottom?: number; margin?: number },
  others: Box[] = [],
): boolean {
  const margin = view.margin ?? 8;
  const top = (view.padTop ?? 0) + margin;
  const bottom = view.height - (view.padBottom ?? 0) - margin;
  return fan.offsets.every(([dx, dy], index) => {
    const [width, height] = fan.targets[index];
    const box = { x: spot.x + dx, y: spot.y + dy, width, height };
    const inside = box.x - width / 2 >= margin && box.x + width / 2 <= view.width - margin && box.y - height / 2 >= top && box.y + height / 2 <= bottom;
    return inside && others.every((other) => !boxesOverlap(box, other, 0));
  });
}

let cached: { key: string; groups: PinGroups } | null = null;

/**
 * `pinGroupsByZoom`, kept while the pins say the same things: a screen that
 * rebuilds its pin list on every render does not regroup on every render.
 */
export function pinGroupsFor(pins: GroupablePin[], options: PinGroupOptions = {}): PinGroups {
  const key = JSON.stringify([
    options.maxZoom ?? null,
    options.textScale ?? null,
    pins.map((pin) => [pin.id, pin.lat, pin.lng, pin.label, pin.open, pin.priceMinor ?? null, !!pin.selected, !!pin.ask, pin.kind ?? null, !!pin.locationOnly]),
  ]);
  if (cached?.key !== key) cached = { key, groups: pinGroupsByZoom(pins, options) };
  return cached.groups;
}
