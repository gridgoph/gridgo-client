/* global __dirname */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { build } = require("esbuild");
const { chromium } = require("playwright-core");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const sharp = require("sharp");
const root = path.resolve(__dirname, "../../..");
const out = path.join(root, "dist/store");
const devices = {
  iphone: { width: 393, height: 854, top: 59, bottom: 34, platform: "ios", scale: 3 },
  android: { width: 360, height: 768, top: 36, bottom: 24, platform: "android", scale: 3 },
  frameless: { width: 414, height: 736, top: 32, bottom: 20, platform: "android", scale: 1080 / 414 },
};

// Static imports let the release kit track the app. No service module, auth
// configuration, upload, map, native bridge or environment file is bundled.
async function bundle() {
  const adapters = path.join(__dirname, "platform.jsx");
  const result = await build({
    absWorkingDir: root, entryPoints: [path.join(__dirname, "views.jsx")],
    bundle: true, write: false, jsx: "automatic", logLimit: 8,
    define: { "process.env.NODE_ENV": '"production"', __DEV__: "false" },
    loader: { ".png": "dataurl", ".jpg": "dataurl", ".svg": "dataurl", ".ttf": "empty", ".otf": "empty" },
    resolveExtensions: [".web.js", ".web.tsx", ".tsx", ".ts", ".jsx", ".js", ".json"],
    plugins: [{
      name: "gridgo-store",
      setup(b) {
        b.onResolve({ filter: /^react-native$/ }, ({ importer }) => ({
          path: importer.includes("node_modules") ? path.join(root, "node_modules/react-native-web/dist/index.js") : path.join(__dirname, "native.jsx"),
        }));
        b.onResolve({ filter: /^react-native-css\/components$/ }, () => ({ path: path.join(root, "node_modules/react-native-css/dist/module/components/index.js") }));
        b.onResolve({ filter: /^(expo-router(\/react-navigation)?|expo-(web-browser|image)|react-native-(gesture-handler|safe-area-context|keyboard-controller|reanimated))$/ },
          () => ({ path: adapters }));
        b.onResolve({ filter: /^@\/(store\/|hooks\/use(AppActive|ChatDraft|ReducedMotion|FontScale|Theme|LiveRefresh|StartPrintJob|ArtworkImage)$|components\/(AppearanceSheet|QuickActionsSheet|Sheet|ChatPhoto|OrderFlowErrorBoundary|oneOrder\/(CarryOver|Services))$|lib\/(matchPrefetch|oneOrder)$)/ },
          () => ({ path: adapters }));
        b.onResolve({ filter: /^@\/lib\/api$/ }, () => ({ path: "api", namespace: "store" }));
        b.onLoad({ filter: /.*/, namespace: "store" }, () => {
          const source = fs.readFileSync(path.join(root, "lib/api.ts"), "utf8");
          const php = source.match(/export function formatPhp\([^]*?\n\}/);
          assert(php, "Review the new currency formatter");
          return { loader: "ts", resolveDir: __dirname, contents: php[0] +
            '\nexport { getShopChat } from "./platform.jsx"; export class ApiError extends Error {}\n'+
            'const offline=()=>{throw Error("Not available offline")};\n'+
            'export { offline as getFileDownloadUrl, offline as sendShopChatMessage, offline as productCategoriesNow, offline as catalogBoardPage, offline as getCatalogShop };' };
        });
      },
    }],
  });
  return result.outputFiles[0].text;
}

const fonts = ["Regular", "Medium", "Bold", "Black"].map((face) => {
  const data = fs.readFileSync(path.join(root, "assets/fonts/Satoshi-" + face + ".otf"), "base64");
  return "@font-face{font-family:Satoshi-" + face + ";src:url(data:font/otf;base64," + data + ") format('opentype')}";
}).join("\n");
async function styles() {
  const from = path.join(root, "global.css");
  const input = fs.readFileSync(from, "utf8").replace('"tailwindcss/utilities.css";',
    '"tailwindcss/utilities.css" source(none);\n@source "./components";\n@source "./app";\n@source "./docs/store/renderer/views.jsx";');
  const { css } = await postcss([tailwind({ base: root, optimize: false })]).process(input, { from });
  assert(css.includes(".gg-page") && css.includes(".text-h3"), "The app CSS did not compile");
  return fonts + css + `
    html,body,#root{display:flex;flex:1;flex-direction:column;height:100%;margin:0;overflow:hidden}
    *{font-synthesis:none;scrollbar-width:none}
    ::-webkit-scrollbar{display:none} textarea{resize:none!important} svg{flex-shrink:0}
  `;
}

async function browserForArtwork() {
  const executablePath = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((file) => file && fs.existsSync(file));
  assert(executablePath, "Install Chromium or set CHROME_PATH");
  return chromium.launch({ executablePath, headless: true, args: ["--disable-background-networking", "--font-render-hinting=none"] });
}

async function offlinePage(browser, device) {
  const page = await browser.newPage({
    viewport: { width: device.width, height: device.height }, deviceScaleFactor: device.scale || 1,
    colorScheme: device.theme || "light", timezoneId: "Asia/Manila", locale: "en-PH", reducedMotion: "reduce",
    serviceWorkers: "block", offline: true,
  });
  const failures = [];
  page.on("pageerror", (error) => failures.push(error.stack));
  await page.route("**/*", (route) => {
    failures.push("Unexpected URL in artwork");
    return route.abort();
  });
  await page.setContent('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; script-src \'unsafe-inline\'"></head><body><div id="root"></div></body></html>');
  return { page, failures };
}

// Each crop comes from the rendered control at its own measured position.
// If the app changes we fail on a missing control or a clipped crop.
async function featureBox(page, scene) {
  const byId = (id) => page.getByTestId(id);
  const target = {
    home: byId("home-category-circles"),
    timing: byId("how-soon-soon"),
    priorities: byId("priority-speed"),
    artwork: byId("store-preview").getByRole("tablist"),
    tracking: byId("tracker-ready-by").locator("../../.."),
    chat: page.getByText("How does the yellow look on matte paper?", { exact: true }).locator(".."),
  }[scene.id];
  assert.equal(await target.count(), 1, "Missing or ambiguous " + scene.id + " control");
  const box = await target.boundingBox();
  assert(box?.width > 0 && box.height > 0 && box.y > 0, scene.id + " focus is hidden");
  // Keep the shadow and frame clear of neighboring text and pictures.
  const bounds = await target.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    let before = 0;
    let after = innerHeight;
    function guard(node, rect) {
      if (element.contains(node) || !rect.width || !rect.height) return;
      if (rect.bottom <= top) before = Math.max(before, rect.bottom);
      if (rect.top >= bottom) after = Math.min(after, rect.top);
    }
    const text = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (text.nextNode()) {
      if (!text.currentNode.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(text.currentNode);
      guard(text.currentNode, range.getBoundingClientRect());
    }
    for (const image of document.querySelectorAll('img,svg,[data-testid="priority-quality"],[data-testid="how-soon-regular"]')) guard(image, image.getBoundingClientRect());
    return { before, after };
  });
  return { ...box, ...bounds };
}

async function capture(browser, scenes, targets = Object.keys(devices)) {
  fs.mkdirSync(out, { recursive: true });
  const [script, css] = await Promise.all([bundle(), styles()]);
  // Render the app's dark lockup at high resolution for the black header.
  // Native capture imports use the same logo even when no scenes are staged.
  const logoDevice = { width: 520, height: 120, scale: 2, platform: "ios", theme: "dark", scene: "logo" };
  const frames = [{ device: logoDevice }];
  for (const scene of scenes) for (const target of targets) {
    frames.push({ target, scene, device: { ...devices[target], theme: scene.theme, scene: scene.id } });
  }
  let logo;
  for (const { device, target, scene } of frames) {
    const { page, failures } = await offlinePage(browser, device);
    try {
      await page.evaluate((metrics) => { window.storeDevice = metrics; }, device);
      await page.addScriptTag({ content: script });
      await page.addStyleTag({ content: css });
      await page.evaluate(async () => {
        await Promise.all(["Regular", "Medium", "Bold", "Black"].map((face) => document.fonts.load("16px Satoshi-" + face)));
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        await Promise.all(Array.from(document.images, (img) => img.decode()));
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      });
      if (failures.length) throw Error(failures.join("\n"));
      if (device.scene === "logo") {
        const lockup = page.getByTestId("gridgo-lockup-text").locator("..");
        assert.equal(await lockup.locator("circle").count(), 9, "Missing GRIDGO mark");
        assert.equal((await lockup.innerText()).replace(/\s/g, ""), "GRIDGO", "Missing wordmark");
        logo = await lockup.screenshot({ animations: "disabled" });
        continue;
      }
      const basename = target + "-" + scene.id;
      const data = await page.screenshot({ animations: "disabled" });
      await sharp(data).removeAlpha().png().toFile(path.join(out, basename + ".png"));
      if (scene.id === "timing" && target === "iphone") {
        const art = await page.getByTestId("how-soon-picture").locator("svg").evaluate((svg) => svg.outerHTML);
        fs.writeFileSync(path.join(out, "printer.svg"), art);
      }
      const summary = await page.evaluate(() => ({
        text: document.body.innerText.replace(/\s+/g, " ").trim(), images: document.images.length,
        firstText: document.querySelector(".text-h3")?.getBoundingClientRect().height,
      }));
      console.log(basename, summary.text.slice(0, 60), summary.images);
      assert(summary.text.includes(scene.expect), "Check the app content for " + basename);
      const box = await featureBox(page, scene);
      assert(box.y + box.height <= device.height - device.bottom && box.x + box.width <= device.width, "Control does not fit");
      fs.writeFileSync(path.join(out, basename + ".json"), JSON.stringify({ ...summary, box }, null, 2));
    } finally {
      await page.close();
    }
  }
  assert(logo, "Missing GRIDGO header logo");
  return logo;
}
module.exports = { browserForArtwork, offlinePage, capture, fonts, out, devices };

if (require.main === module) {
  (async () => {
    const browser = await browserForArtwork();
    try {
      const scenes = require("./scenes.json");
      const subset = process.argv.slice(2);
      await capture(browser, scenes.filter((s) => !subset.length || subset.includes(s.id)), ["android"]);
    } finally {
      await browser.close();
    }
  })().catch((e) => { console.error(e); process.exitCode = 1; });
}
