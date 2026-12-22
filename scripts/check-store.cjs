// Check the exported files without relying on a browser, a signing key or a store account.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("node:module").createRequire(require.resolve("../docs/store/renderer/package.json"))("sharp");
const scenes = require("../docs/store/renderer/scenes.json");
const kit = path.resolve(__dirname, "../docs/store");
const formats = { iphone: [1320, 2868], play: [1080, 1920], "play/frameless": [1080, 1920] };
const shots = scenes.map(({ id }, index) => String(index + 1).padStart(2, "0") + "-" + id + ".png");

async function check({ root = kit, generate = false } = {}) {
  assert.equal(shots.length, 6);
  assert.equal(new Set(shots).size, shots.length);
  const files = { "preview.png": [1756, 1139, 4], "play/feature.png": [1024, 500], "play/icon.png": [512, 512, 4] };
  for (const [folder, dimensions] of Object.entries(formats)) {
    const expected = folder === "play" ? [...shots, "feature.png", "icon.png"] : shots;
    const images = fs.readdirSync(path.join(root, folder)).filter((f) => /\.(png|jpeg|jpg|webp)$/i.test(f));
    assert.deepEqual(images.sort(), expected, folder + " image sequence changed");
    for (const name of shots) files[folder + "/" + name] = dimensions;
  }
  const seen = new Set();
  const hashes = [];
  for (const name of Object.keys(files).sort()) {
    const [width, height, channels = 3] = files[name];
    const bytes = fs.readFileSync(path.join(root, name));
    const image = sharp(bytes);
    const m = await image.metadata();
    assert.deepEqual([m.format, m.width, m.height, m.space, m.depth, m.channels],
      ["png", width, height, "srgb", "uchar", channels], "Incorrect image format for " + name);
    assert(!m.exif && !m.xmp && !m.iptc && !m.comments?.length, "Private metadata in " + name);
    if (m.hasAlpha) assert((await image.stats()).isOpaque, "Unexpected transparency in " + name);
    // Inspect the actual printed background, including when importing native captures.
    const feature = name === "play/feature.png";
    if (feature || /^(iphone|play)\/\d{2}-/.test(name)) {
      const edge = feature
        ? { left: 0, top: 1, width, height: 1 }
        : { left: 1, top: 0, width: 1, height };
      const pixels = await image.extract(edge).raw().toBuffer();
      const colors = [pixels.subarray(0, 3), pixels.subarray(-3)].map((rgb) => rgb.toString("hex"));
      assert.deepEqual(colors, feature ? ["000000", "ffde58"] : ["ffde58", "000000"],
        name + " must use GRIDGO yellow and black");
      // Inside the black logo area the app mark has light dots and yellow GO.
      const header = feature
        ? { left: 124, top: 92, width: 188, height: 43 }
        : { left: Math.round(width * .39), top: 1, width: Math.round(width * .22), height: Math.round(width * .08) };
      const logo = await sharp(bytes).extract(header).raw().toBuffer();
      let dots = 0, go = 0;
      for (let i = 0; i < logo.length; i += 3) {
        const x = (i / 3) % header.width;
        if (x < header.width / 4 && logo[i] > 210 && logo[i + 2] > 210) dots++;
        if (x > header.width * .65 && logo[i] > 240 && logo[i + 1] > 195 && logo[i + 2] < 120) go++;
      }
      assert(dots > 100 && go > 100, name + " is missing the GRIDGO header logo");
    }
    const sum = createHash("sha256").update(bytes).digest("hex");
    assert(!seen.has(sum), "Repeated image " + name);
    seen.add(sum);
    hashes.push(sum + "  " + name);
  }
  const alt = scenes.map(({ alt }, index) => {
    assert(alt.trim() && alt.length <= 140, "Check alt text for " + shots[index]);
    return shots[index] + "\n" + alt;
  });
  alt.push("feature.png\nThe GRIDGO logo above “From file to print.” beside a yellow printer and clock.");
  const manifest = { "SHA256SUMS": hashes.join("\n") + "\n", "alt-text.txt": alt.join("\n\n") + "\n" };
  for (const [file, text] of Object.entries(manifest)) {
    const dest = path.join(root, file);
    if (generate) fs.writeFileSync(dest, text);
    else assert.equal(fs.readFileSync(dest, "utf8"), text, file + " is out of date. Review changes and regenerate.");
  }
  console.log("Checked " + hashes.length + " images, including both Android series, plus alt text.");
  return [...Object.keys(files).sort(), ...Object.keys(manifest)];
}

function pack(assets) {
  const dist = path.resolve(kit, "../../dist");
  fs.mkdirSync(dist, { recursive: true });
  const temp = fs.mkdtempSync(path.join(dist, "store-zip-"));
  const archive = "GRIDGO-store-kit.zip";
  try {
    const zip = path.join(temp, archive);
    const docs = ["README.md", "FIRSTMATE.md", "release-checks.md", "iphone/testflight.txt"];
    execFileSync("zip", ["-q", "-X", zip, ...docs, ...assets], { cwd: kit });
    execFileSync("unzip", ["-tq", zip]);
    fs.renameSync(zip, path.join(dist, archive));
    console.log(path.join(dist, archive));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { check };
if (require.main === module) {
  check().then((assets) => {
    if (process.argv.includes("--pack")) pack(assets);
  }).catch((error) => { console.error(error); process.exitCode = 1; });
}
