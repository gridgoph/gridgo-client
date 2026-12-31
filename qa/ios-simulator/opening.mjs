// Picks the opening animation out of testOpening's screenshots, and nothing else.
// Usage: node opening.mjs <exported attachments> <output folder> <light|dark>
//
// Keeps at most:
//   opening-dots-<theme>.png   the dots on the app's own light or dark page
//   opening-held-<theme>.png   GRIDGO held on the yellow field, with yellow GO
//   opening-field-<theme>.png  only without a held frame: the yellow field seen
// Every other screenshot (Home Screen, splash, welcome) is only counted.
// Prints one line for the summary. A miss is reported, never an error.
import { Buffer } from "node:buffer";
import { copyFileSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { inflateSync } from "node:zlib";

const [from, to, theme] = process.argv.slice(2);
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Pixels per point on every phone run.sh may pick. */
const POINT = 3;

/** An RGB reader for the plain PNGs XCTest saves. Throws on anything else. */
function open(path) {
  const file = readFileSync(path);
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  const parts = [];
  let head;
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") head = body;
    if (type === "IDAT") parts.push(body);
    at += 12 + length;
  }
  const [width, height] = [head.readUInt32BE(0), head.readUInt32BE(4)];
  const [depth, colour, , , interlaced] = head.subarray(8);
  if (![8, 16].includes(depth) || ![2, 6].includes(colour) || interlaced) throw new Error("unexpected PNG format");
  const sample = depth / 8;
  const pixel = (colour === 6 ? 4 : 3) * sample;
  const stride = width * pixel;
  const raw = inflateSync(Buffer.concat(parts));
  if (raw.length < height * (stride + 1)) throw new Error("incomplete PNG");
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= pixel ? data[row + x - pixel] : 0;
      const up = y ? data[row + x - stride] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const corner = y && x >= pixel ? data[row + x - stride - pixel] : 0;
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[row + x] = raw[line + x] + add;
    }
  }
  const rgb = (x, y) => {
    const at = Math.round(y) * stride + Math.round(x) * pixel;
    return [data[at], data[at + sample], data[at + 2 * sample]];
  };
  return { width, height, rgb };
}

// The dark page is pure black and the splash is #111111, so the two stay apart.
const isPage = (p) => (theme === "dark" ? Math.max(...p) < 12 : Math.min(...p) > 240);
const isYellow = ([r, g, b]) => r > 225 && g > 190 && b < 150 && r - b > 100;

/** What one screenshot shows, and how good a picture of it this is. */
function look({ width, height, rgb }) {
  const edges = [];
  for (let part = 0.15; part < 0.9; part += 0.05) {
    edges.push(rgb(width * 0.02, height * part), rgb(width * 0.98, height * part));
  }
  const [midX, midY] = [width / 2, height / 2];

  if (edges.every(isYellow)) {
    // Compared with the field itself, so a colour profile cannot move the line.
    const field = edges[0];
    let [all, dark, go, darkX, goX] = [0, 0, 0, 0, 0];
    for (let y = midY - 30 * POINT; y < midY + 30 * POINT; y += 2) {
      for (let x = midX - 160 * POINT; x < midX + 160 * POINT; x += 2) {
        const [r, g, b] = rgb(x, y);
        all++;
        if (Math.max(r, g, b) < 60) { dark++; darkX += x; }
        else if (field[0] - r < 30 && field[1] - g >= 15 && field[2] - b >= 30) { go++; goX += x; }
      }
    }
    // Lettering covers a few hundredths of the band. A yellow block behind dark
    // letters covers far more, and all-dark lettering has no GO at all.
    const held = dark / all > 0.02 && go / all > 0.015 && go / all < 0.09 && goX / go > darkX / dark;
    return held ? { kind: "held", score: dark + go } : { kind: "field", score: dark + go };
  }

  if (edges.every(isPage)) {
    // The dots fill an 80-point square in the middle, with clear page around it.
    for (let away = -60; away <= 60; away += 2) {
      for (const [dx, dy] of [[away, -60], [away, 60], [-60, away], [60, away]]) {
        if (!isPage(rgb(midX + dx * POINT, midY + dy * POINT))) return { kind: "other" };
      }
    }
    let [all, yellow, marks] = [0, 0, 0];
    for (let y = midY - 40 * POINT; y < midY + 40 * POINT; y += 2) {
      for (let x = midX - 40 * POINT; x < midX + 40 * POINT; x += 2) {
        const p = rgb(x, y);
        all++;
        if (isYellow(p)) yellow++;
        else if (!isPage(p)) marks++;
      }
    }
    if (yellow / all > 0.02 && marks / all > 0.2) return { kind: "dots", score: yellow + marks };
  }
  return { kind: "other" };
}

// Xcode appends an index and an identifier: "opening-shot-light-7_0_<id>.png".
const ours = new RegExp(`^opening-shot-${theme}-(\\d+)(?:_|\\.)`);
const shots = JSON.parse(readFileSync(join(from, "manifest.json"), "utf8"))
  .flatMap((test) => test.attachments ?? [])
  .map((file) => ({ path: join(from, basename(file.exportedFileName)), order: ours.exec(file.suggestedHumanReadableName ?? "")?.[1] }))
  .filter((shot) => shot.order !== undefined)
  .sort((a, b) => a.order - b.order);
const best = {};
const count = { dots: 0, field: 0, held: 0, other: 0, unreadable: 0 };
for (const { path } of shots) {
  let seen;
  try {
    seen = look(open(path));
  } catch {
    count.unreadable++;
    continue;
  }
  // The same dots can mark a wait later on. Before the yellow they are the opening.
  if (seen.kind === "dots" && count.field + count.held) seen = { kind: "other" };
  count[seen.kind]++;
  if (seen.kind !== "other" && !(best[seen.kind]?.score >= seen.score)) best[seen.kind] = { path, score: seen.score };
}

if (best.held) delete best.field;
for (const [kind, { path }] of Object.entries(best)) copyFileSync(path, join(to, `opening-${kind}-${theme}.png`));

const said = best.held
  ? "seen, with yellow GO held on the yellow field"
  : best.field
    ? "held frame not seen. The yellow field was caught without a solid GRID and yellow GO, so look at the picture"
    : "held frame not seen. The screenshots missed it, which says nothing about the animation";
const counts = Object.entries(count).map(([kind, n]) => `${n} ${kind}`).join(", ");
console.log(`${said} (${shots.length} screenshots: ${counts})`);
