/** Run from the client root with Node 24, just like CI. */
const fs = require("node:fs");
const path = require("node:path");
const { fileURLToPath, pathToFileURL } = require("node:url");
const { registerHooks } = require("node:module");
const ts = require("typescript");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { readIconFiles } = require("../babel-lucide-icons");
const { setTheme } = require("./native.cjs");

// Compile the same TSX modules Metro uses. Redirect only their native hosts,
// animation hooks and the font asset loader for static SVG export.
const native = new Set(["react-native", "react-native-reanimated", "@/hooks/useReducedMotion", "@/hooks/useTheme", "@/constants/fonts"]);
registerHooks({
  resolve(id, context, next) {
    if (id === "react-native-svg" || native.has(id)) {
      return next(id === "react-native-svg" ? require.resolve("./svg.cjs") : require.resolve("./native.cjs"), context);
    }
    if (id.startsWith("@/") || (id.startsWith(".") && /\.tsx?$/.test(context.parentURL))) {
      const base = id.startsWith("@/") ? path.resolve(id.slice(2)) : fileURLToPath(new URL(id, context.parentURL));
      const file = [base + ".tsx", base + ".ts"].find(file => fs.existsSync(file));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    return next(id, context);
  },
  load(url, context, next) {
    if (!/\.tsx?$/.test(url)) return next(url, context);
    const fileName = fileURLToPath(url);
    const { outputText } = ts.transpileModule(fs.readFileSync(fileName, "utf8"), {
      fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    });
    return { format: "commonjs", source: outputText, shortCircuit: true };
  },
});

const { iconLibrary } = require("@/components/icons/library");
const { colors } = require("@/constants/theme");
const icons = [];
const lucide = path.dirname(require.resolve("lucide-react-native"));

function render(Component, props, theme) {
  setTheme(theme);
  let svg = renderToStaticMarkup(createElement(Component, props));
  // The two layers use an animated native transform. Export both end states.
  if (Component.name === "FoldedPaperButton") {
    const [paper, cross] = svg.match(/<svg.*?<\/svg>/gs);
    svg = paper.replace("</svg>", `<g transform="translate(-2 -4) rotate(${props.expanded ? 45 : 0} 34 34)">${cross}</g></svg>`);
  }
  if (Component.name === "AppearancePreview" && props.theme === "system") {
    svg = '<svg viewBox="0 0 100 60">' + svg.replace("</svg><svg ", '</svg><svg x="50" ') + '</svg>';
  }
  svg = svg.replace(/<svg[^>]*>/, root => {
    const [, w, h] = root.match(/viewBox="-?[\d.]+ -?[\d.]+ ([\d.]+) ([\d.]+)"/) ?? [];
    if (!w || !h) throw new Error("Missing viewBox for " + Component.name);
    return root.replace(/ (width|height|xmlns)="[^"]*"/g, "")
      .replace("<svg", `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"`);
  });
  if (!svg.startsWith("<svg ") || !/<(rect|path|circle|line|poly)/.test(svg) || /NaN|undefined/.test(svg)) {
    throw new Error("Invalid icon " + Component.name + JSON.stringify(props));
  }
  return svg;
}

function add(group, title, state, source, name, Component, props) {
  const light = render(Component, props, "light");
  const dark = render(Component, props, "dark");
  const attrs = Object.entries(props).map(([key, value]) =>
    ` ${key}=` + (typeof value === "string" ? JSON.stringify(value) : `{${value}}`)).join("");
  const example = `import { ${name} } from "${source}";\n\n<${name}${attrs} />`;
  const id = [group, title, state].filter(Boolean).join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  icons.push({ id, group, title, state, source, example, light, ...(dark !== light && { dark }) });
}

for (const [group, entries] of Object.entries(iconLibrary)) {
  for (const { title, state, source, Component, props } of entries) {
    add(group, title, state, "@/components/" + source, Component.name, Component, props);
  }
}

// Parse imports, including aliases, and share Metro's mapping of exports to
// per-icon files. This never adds the Lucide namespace to the application.
const table = readIconFiles();
const used = new Map();
for (const folder of ["app", "components", "lib", "hooks", "constants", "store", "data"]) {
  for (const file of fs.readdirSync(folder, { recursive: true })) {
    if (!/\.tsx?$/.test(file) || file.includes("__tests__") || file.endsWith(".d.ts")) continue;
    const source = fs.readFileSync(path.join(folder, file), "utf8");
    if (!source.includes("lucide-react-native")) continue;
    const module = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    for (const statement of module.statements) {
      if (!ts.isImportDeclaration(statement) || statement.moduleSpecifier.text !== "lucide-react-native") continue;
      const clause = statement.importClause;
      if (!clause || clause.isTypeOnly) continue;
      if (clause.name || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) {
        throw new Error("Use named Lucide imports in " + file + " so each icon can be cataloged.");
      }
      for (const spec of clause.namedBindings.elements) {
        if (spec.isTypeOnly) continue;
        const name = (spec.propertyName ?? spec.name).text;
        const key = table.get(name);
        if (!key) throw new Error("Unknown Lucide import " + name + " in " + file);
        used.set(name, key);
      }
    }
  }
}
for (const [name, key] of [...used].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
  add("Lucide", name, "", "lucide-react-native", name, require(path.join(lucide, "icons", key + ".js")), { size: 24 });
}

for (const file of fs.readdirSync("assets/images", { recursive: true }).sort()) {
  if (!file.endsWith(".png") || file.includes("@")) continue;
  const source = "assets/images/" + file.split(path.sep).join("/");
  const title = path.basename(source, ".png").replaceAll("-", " ");
  const id = file.slice(0, -4).split(path.sep).join("-");
  const group = source.includes("/quest/") ? "Quest art" : source.includes("/onboarding/") ? "Onboarding" : "App icons";
  icons.push({ id, group, title, source });
}

if (new Set(icons.map(icon => icon.id)).size !== icons.length) throw new Error("Duplicate icon id");
const license = fs.readFileSync(path.resolve(lucide, "../../LICENSE"), "utf8").replaceAll("\r\n", "\n");
const library = "docs/icons";
const dataPath = path.join(library, "catalog.js");
const data = "// Generated by npm run icons. Edit the source components instead.\n" +
  "const lucideLicense = " + JSON.stringify(license) + ";\nconst catalog = [\n" +
  icons.map(icon => JSON.stringify(icon) + ",").join("\n") + "\n];\n";

if (process.argv.includes("--check")) {
  if (fs.readFileSync(dataPath, "utf8").replaceAll("\r\n", "\n") !== data) {
    throw new Error("Icon library is out of date. Run npm run icons and commit docs/icons/catalog.js.");
  }
} else {
  fs.writeFileSync(dataPath, data);
}

// Optional handoff directory. The catalog works offline even outside the repo.
if (process.argv.includes("--export")) {
  const out = path.resolve("dist/icon-library");
  const write = (file, content) => {
    const dest = path.join(out, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  };
  write("LICENSE-Lucide.txt", license);
  const manifest = icons.map(({ light, dark, ...item }) => {
    if (!light) {
      write(item.source, fs.readFileSync(item.source));
      return item;
    }
    const files = {};
    for (const theme of ["light", "dark"]) {
      const file = `svg/${theme}/${item.id}.svg`;
      const svg = theme === "dark" && dark ? dark : light;
      const content = svg.replaceAll("currentColor", colors[theme].textPrimary);
      const notice = item.group === "Lucide" ? renderToStaticMarkup(createElement("metadata", null, license)) : "";
      write(file, content.replace("</svg>", () => notice + "</svg>") + "\n");
      files[theme] = file;
    }
    return { ...item, files };
  });
  write("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  const standalone = icons.map(item => item.light ? item : {
    ...item, png: "data:image/png;base64," + fs.readFileSync(item.source, "base64"),
  });
  const script = "const lucideLicense = " + JSON.stringify(license) + ";\nconst catalog = " + JSON.stringify(standalone) + ";";
  const page = fs.readFileSync(path.join(library, "index.html"), "utf8");
  write("GRIDGO-Icons.html", page.replace('<script src="catalog.js"></script>',
    () => "<script>" + script.replaceAll("<", "\\u003c") + "</script>"));
  // Keep the original high-density sprite sheets available to native clients.
  for (const file of fs.readdirSync("assets/images/quest")) {
    if (/@[23]x\.png$/.test(file)) write("assets/images/quest/" + file, fs.readFileSync("assets/images/quest/" + file));
  }
}
console.log(`${icons.length} catalog entries, including ${used.size} Lucide imports.`);
