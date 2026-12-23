// Render the app in isolation before laying out the store artwork.
const assert = require("node:assert/strict");
/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");
const { browserForArtwork, offlinePage, capture, fonts, out, devices } = require("../docs/store/renderer/render.cjs");
const sharp = require("node:module").createRequire(require.resolve("../docs/store/renderer/package.json"))("sharp");
const scenes = require("../docs/store/renderer/scenes.json");
const kit = path.join(__dirname, "../docs/store");
const { check } = require("./check-store.cjs");
const src = (buffer) => "data:image/png;base64," + buffer.toString("base64");
// Use the same two inks across all store frames, regardless of app theme.
const yellow = fs.readFileSync(path.join(__dirname, "../global.css"), "utf8")
  .match(/--color-action-yellow:\s*(#[0-9a-f]{6});/i)?.[1];
assert(yellow, "Check the GRIDGO yellow token");
const black = "#000000";

const layout = {
  iphone: { width: 1320, height: 2868, screen: 1012, top: 426, rim: 27, curve: 138 },
  android: { width: 1080, height: 1920, screen: 698, top: 298, rim: 19, curve: 80 },
  frameless: { width: 1080, height: 1920, screen: 1080, top: 0, rim: 0, curve: 0 },
};

function registration(x, y, size, ink) {
  return `<g transform="translate(${x} ${y}) scale(${size / 48})" fill="none" stroke="${ink}" stroke-width="4" opacity=".7">
    <circle r="16"/><path d="M-26 0H26M0 -26V26"/></g>`;
}

function paper(w, h) {
  // One sheet held against a black surface. The dashed cut follows its edge.
  const edge = `M0 ${h*.83} L${w} ${h*.717}`;
  return `<svg width="${w}" height="${h}" style="position:absolute;inset:0" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="${yellow}"/>
    <path d="${edge}V${h}H0Z" fill="${black}"/>
    <path d="${edge}" transform="translate(0 -22)" stroke="${black}" stroke-dasharray="13 15" stroke-width="3"/>
    ${registration(w*.936, h*.88, w*.033, yellow)}
    <path d="M0 -40Q4 -4 34 0Q4 4 0 40Q-4 4 -34 0Q-4 -4 0 -40Z"
      transform="translate(${w*.063} ${h*.266}) scale(${w/1300})" fill="${black}"/>
    <path d="M0 -23Q2 -3 20 0Q2 3 0 23Q-2 3 0 -23Z"
      transform="translate(${w*.93} ${h*.314})" fill="${black}"/>
  </svg>`;
}

function status(w, h, ios, dark, framed) {
  const color = dark ? "white" : "#101115";
  const r = w / (ios ? 393 : 360);
  const y = ios ? 29 : 18;
  const battery = ios
    ? '<rect x="42" y="1" width="24" height="11" rx="3" fill="none" stroke="currentColor"/><rect x="43.6" y="2.6" width="20.8" height="7.8" rx="2"/><path d="M68 5q3 2 0 4Z"/>'
    : '<path d="M55 1h2v-2h4v2h2v13h-8Z"/>';
  const cutout = !framed ? "" : ios
    ? '<rect x="-56" y="10" rx="16" width="112" height="33" fill="black"/><circle cx="40" cy="26" r="5.8" fill="#111216"/><circle cx="40" cy="26" r="3.5" fill="#191c28"/>'
    : '<circle cy="17" r="7" fill="#050506"/>';
  return `<svg width="${w}" height="${h}" style="position:absolute;inset:0;color:${color}" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
    <g transform="scale(${r})">
      <text x="${ios ? 53 : 24}" y="${y+5}" style="font: ${ios ? 15 : 13}px Satoshi-Black">9:41</text>
      <g transform="translate(${w/(2*r)} 0)">${cutout}
        <rect x="-60" y="${h/r-10}" height="4" width="120" rx="2" opacity=".85"/>
      </g>
      <g transform="translate(${w/r-(ios ? 98 : 80)} ${y-6})">
        <path d="M0 8h3v5H0ZM4.4 6h3v7h-3ZM8.8 3h3v10h-3ZM13.2 0h3v13h-3Z"/>
        <path d="M21 4q8-7 17 0l-2 2q-6-5-13 0ZM24 7q6-5 11 0l-2 2q-4-3-7 0ZM27 10q3-2 5 0l-2.5 3Z"/>
        ${battery}
      </g>
    </g>
  </svg>`;
}

async function raster(browser, width, height, markup, target) {
  const { page, failures } = await offlinePage(browser, { width, height });
  try {
    await page.addStyleTag({ content: fonts + `
      *{box-sizing:border-box;margin:0;padding:0}
      body{overflow:hidden;background:#fff}
      #root{position:relative;width:${width}px;height:${height}px;font-family:Satoshi-Bold,sans-serif}
      img{display:block;width:100%;height:100%}
    ` });
    await page.evaluate(async (html) => {
      document.getElementById("root").innerHTML = html;
      await Promise.all(Array.from(document.images, (img) => img.decode()));
      await document.fonts.ready;
      for (const line of document.querySelectorAll("[data-fit]")) {
        while (line.scrollWidth > line.clientWidth && parseFloat(line.style.fontSize) > 30) {
          line.style.fontSize = parseFloat(line.style.fontSize) - 1 + "px";
        }
        if (line.scrollWidth > line.clientWidth) throw Error("Store copy exceeds canvas");
      }
      const header = document.querySelector("header");
      if (header) {
        const [brand, title, caption] = Array.from(header.children, (el) => el.getBoundingClientRect());
        if (brand.bottom > title.top || title.bottom > caption.top || caption.bottom > header.getBoundingClientRect().bottom) {
          throw Error("Store header overlaps the logo, text or phone");
        }
      }
    }, markup);
    assert.deepEqual(failures, []);
    const data = await page.screenshot({ animations: "disabled" });
    await sharp(data).removeAlpha().toColourspace("srgb").png({ compressionLevel: 9 }).toFile(target);
  } finally {
    await page.close();
  }
}

// Only pixels from the relevant control are lifted. Its center stays aligned
// with the same feature in the screen. The phone and its content scale together.
async function frame(browser, target, scene, file, native, logo) {
  const { width, height, top, rim } = layout[target];
  const device = devices[target];
  const ios = target === "iphone";
  const plain = target === "frameless";
  const dark = scene.theme === "dark";
  const raw = path.join(out, target + "-" + scene.id);
  const image = native || fs.readFileSync(raw + ".png");
  const screen = native && target === "android" ? 822 : layout[target].screen;
  // Android puts the clock close to the corner. A tighter curve keeps it whole.
  const curve = native && target === "android" ? 44 : layout[target].curve;
  const h = Math.round(screen * (native ? height / width : device.height / device.width));
  // The device already supplies the status bar. Keep the frameless capture pixel for pixel.
  if (native && plain) return fs.writeFileSync(file, image);
  const content = `<img src="${src(image)}">${native ? "" : status(screen, h, ios, dark, !plain)}`;
  if (plain) return raster(browser, width, height, content, file);
  const line = "position:absolute;left:4%;width:92%;text-align:center;white-space:nowrap;line-height:1.08;color:" + black;
  const header = `<header style="position:absolute;inset:0 0 auto;height:${top}px">
    <div style="display:flex;align-items:center;justify-content:center;margin:auto;background:${black};width:27%;height:${width*.083}px;border-radius:0 0 ${width*.019}px ${width*.019}px">
      <img alt="GRIDGO" style="width:78%;height:auto" src="${src(logo)}">
    </div>
    <div data-fit style="${line};font-family:Satoshi-Black;font-size:${width*.084}px;letter-spacing:-.046em;top:${top*.35}px">${scene.title}</div>
    <div data-fit style="${line};font-size:${width*.038}px;letter-spacing:-.018em;top:${top * (ios ? .696 : .732)}px">${scene.caption}</div>
  </header>`;
  const pw = screen + 2 * rim;
  const radius = curve + rim;
  const buttons = [[-5, .21, .058], [-5, .28, .058], [pw - 3, .27, .096]]
    .map(([x, y, length]) => `<div style="position:absolute;left:${x}px;top:${y*h}px;width:9px;height:${length*h}px;background:#35363a;border:2px solid #18181b;border-radius:5px"></div>`).join("");
  const phone = `<div style="position:absolute;top:${top}px;left:${(width-pw)/2}px;width:${pw}px;height:${h+2*rim}px;background:#0a0a0c;
    border-radius:${radius}px;box-shadow:0 38px 65px -21px #00000065,0 10px 17px -5px #0000004d,inset 0 0 0 2px #111114,inset 0 0 0 6px #828282,inset 0 0 0 9px #363638">
    ${buttons}<div style="position:absolute;top:${rim}px;left:${rim}px;width:${screen}px;height:${h}px;border-radius:${curve}px;overflow:hidden">${content}</div>
  </div>`;
  assert(top + h + 2 * rim < height, "Frame out of bounds");
  const frameHtml = paper(width, height) + header + phone;
  // Native controls can move with the OS, language and safe areas. Never use
  // offline coordinates to crop or enlarge them.
  if (native) return raster(browser, width, height, frameHtml, file);
  const { box } = JSON.parse(fs.readFileSync(raw + ".json"));
  const clip = {
    left: Math.round(box.x * device.scale), top: Math.round(box.y * device.scale),
    width: Math.round(box.width * device.scale), height: Math.round(box.height * device.scale),
  };
  const crop = await sharp(image).extract(clip).png().toBuffer();
  const ratio = screen / device.width;
  const offset = top + rim;
  const limitTop = Math.ceil(offset + (box.before + 7) * ratio);
  const limitBottom = Math.floor(offset + (box.after - (scene.id === "chat" ? 3 : 7)) * ratio);
  const padY = scene.id === "home" ? Math.round(2 * ratio) : 0;
  const padX = scene.id === "home" ? Math.round(5 * ratio) : 0;
  const maxWidth = width * (ios ? .90 : .802);
  const inner = Math.floor(Math.min(maxWidth - padX * 2,
    (limitBottom - limitTop - 2 * padY) * clip.width / clip.height));
  const magnified = inner + padX * 2;
  const mh = Math.round(inner * clip.height / clip.width) + padY * 2;
  const desired = offset + (box.y + box.height/2) * ratio - mh/2;
  const y = Math.max(limitTop, Math.min(limitBottom - mh, Math.round(desired)));
  assert(inner > box.width * ratio && y >= limitTop && y + mh <= limitBottom, scene.id + " highlight overlaps its neighbors");
  const corner = Math.round(magnified * (scene.id === "artwork" ? .035 : .05));
  const stroke = dark ? "#6c6c73" : "#fff";
  const focus = `<div style="position:absolute;top:${y}px;padding:${padY}px ${padX}px;left:${(width-magnified)/2}px;width:${magnified}px;height:${mh}px;
      border-radius:${corner}px;background:${dark ? "#101010" : "#f8f8f8"};overflow:hidden;
      box-shadow:0 0 0 4px ${stroke},0 8px 24px #14131842,0 4px 6px #14131812">
      <img src="${src(crop)}"></div>`;
  assert(y > top, "Highlight out of bounds");
  return raster(browser, width, height, frameHtml + focus, file);
}

async function feature(browser, destination, logo) {
  // The printer is the actual PrintTimingArt vector, drawn by the app above.
  const printer = fs.readFileSync(path.join(out, "printer.svg"), "utf8");
  const background = `<svg width="1024" height="500" style="position:absolute" xmlns="http://www.w3.org/2000/svg">
    <rect width="1024" height="500" fill="${yellow}"/>
    <path d="M0 0H512L449 500H0Z" fill="${black}"/>
    <path d="M524 0L461 500" stroke="${black}" stroke-width="2" stroke-dasharray="9 8"/>
    ${registration(65, 60, 26, yellow)}${registration(963, 425, 25, black)}
  </svg>`;
  const flyer = `<div style="position:absolute;top:147px;left:121px;font:78px/1.11 Satoshi-Black;letter-spacing:-3.1px;color:${yellow}">Design.<br>Tap.<br>Print</div>
    <img alt="GRIDGO" src="${src(logo)}" style="position:absolute;top:92px;left:124px;width:188px;height:auto">
    <div style="position:absolute;top:91px;left:503px;width:446px;height:321px;transform:rotate(-5deg)">${printer}</div>`;
  await raster(browser, 1024, 500, background + flyer, path.join(destination, "play/feature.png"));
}

async function nativeShots(directory, names) {
  const captures = new Map();
  for (const [folder, { width, height }] of [["iphone", layout.iphone], ["play", layout.android]]) {
    for (const name of names) {
      const key = folder + "/" + name;
      const image = sharp(path.join(directory, key));
      const m = await image.metadata();
      assert(m.format === "png" && m.width === width && m.height === height && (!m.orientation || m.orientation === 1),
        key + " needs a portrait " + width + " × " + height + " PNG");
      if (m.hasAlpha) assert((await image.stats()).isOpaque, key + " has transparency");
      captures.set(key, await image.removeAlpha().toColourspace("srgb").png().toBuffer());
    }
  }
  return captures;
}

async function series() {
  const args = process.argv.slice(2);
  assert(!args.length || (args.length === 2 && args[0] === "--native" && args[1]),
    "Usage: node scripts/store.cjs [--native CAPTURE_DIRECTORY]");
  const names = scenes.map(({ id }, index) => String(index + 1).padStart(2, "0") + "-" + id + ".png");
  const native = args.length ? await nativeShots(args[1], names) : null;
  const destination = native ? path.resolve(out, "../store-native") : kit;
  fs.mkdirSync(path.join(destination, "play"), { recursive: true });
  const browser = await browserForArtwork();
  try {
    const logo = await capture(browser, native ? [] : scenes);
    if (native) {
      for (const file of ["feature.png", "icon.png"]) {
        fs.copyFileSync(path.join(kit, "play", file), path.join(destination, "play", file));
      }
    } else {
      await feature(browser, destination, logo);
      await sharp(path.join(kit, "../../assets/images/icon.png")).resize(512).ensureAlpha().png().toFile(path.join(kit, "play/icon.png"));
    }
    const previews = [];
    for (const target of ["iphone", "android", "frameless"]) {
      const folder = { iphone: "iphone", android: "play", frameless: "play/frameless" }[target];
      fs.mkdirSync(path.join(destination, folder), { recursive: true });
      for (const [index, scene] of scenes.entries()) {
        const name = names[index];
        const file = path.join(destination, folder, name);
        const shot = native?.get((target === "iphone" ? "iphone/" : "play/") + name);
        assert(!native || shot, "Missing device capture " + name);
        await frame(browser, target, scene, file, shot, logo);
        if (target !== "frameless") {
          previews.push({ input: await sharp(file).resize(286).png().toBuffer(), left: 294*index, top: target === "iphone" ? 0 : 630 });
        }
      }
    }
    await sharp({ create: { width: 294*scenes.length - 8, height: 1139, channels: 3, background: "#ffffff" } })
      .composite(previews).png({ compressionLevel: 9 }).toFile(path.join(destination, "preview.png"));
    await check({ root: destination, generate: true });
    console.log("Review " + path.join(destination, "preview.png"));
  } finally {
    await browser.close();
  }
}
series().catch((error) => { console.error(error); process.exitCode = 1; });
