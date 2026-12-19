// Bundle only the icons the app draws.
//
// `import { Check } from "lucide-react-native"` reaches the package's one
// entry file, which requires every icon it ships (1,756 at 1.28) the first
// time any screen asks for one. Metro has no tree shaking here, so all of
// them were in the bundle and all of them were evaluated at launch, for an
// app that draws about 150.
//
// This rewrites each named icon import to the package's own per-icon entry
// (`lucide-react-native/icons/check`), at build time, in Metro and in Jest.
// Screens keep the ordinary import and TypeScript keeps the package's types.
//
// A name this cannot place stays on the package entry, which still works: a
// type, the icon factory, a namespace import. The table is read from the
// installed package, so an upgrade that renames or adds icons needs no edit.
const fs = require("fs");

const PACKAGE = "lucide-react-native";

let iconFiles = null;

/** Export name (`Check`, `CheckIcon`, `LucideCheck`) to its icon file (`check`). */
function readIconFiles() {
  if (iconFiles) return iconFiles;
  // Node takes the package's `require` entry: the one file that names every icon.
  const entry = require.resolve(PACKAGE);
  const source = fs.readFileSync(entry, "utf8");
  const fileOfVariable = new Map();
  for (const match of source.matchAll(/^var (\w+) = require\('\.\/icons\/([a-z0-9-]+)\.js'\);$/gm)) {
    if (match[2] !== "index") fileOfVariable.set(match[1], match[2]);
  }
  const table = new Map();
  for (const match of source.matchAll(/^exports\.(\w+) = (\w+);$/gm)) {
    const file = fileOfVariable.get(match[2]);
    if (file) table.set(match[1], file);
  }
  if (table.size === 0) {
    throw new Error(`${PACKAGE}: no icons found in ${entry}; scripts/babel-lucide-icons.js needs updating for this version`);
  }
  iconFiles = table;
  return table;
}

module.exports = function lucideIcons({ types: t }) {
  const table = readIconFiles();
  return {
    name: "gridgo-lucide-icons",
    visitor: {
      Program: {
        enter(program) {
          let changed = false;
          for (const statement of program.get("body")) {
            if (!statement.isImportDeclaration()) continue;
            const node = statement.node;
            if (node.source.value !== PACKAGE || node.importKind === "type") continue;
            const kept = [];
            const single = [];
            for (const specifier of node.specifiers) {
              const name =
                t.isImportSpecifier(specifier) && specifier.importKind !== "type"
                  ? t.isIdentifier(specifier.imported)
                    ? specifier.imported.name
                    : specifier.imported.value
                  : null;
              const file = name ? table.get(name) : undefined;
              if (!file) {
                kept.push(specifier);
                continue;
              }
              single.push(
                t.importDeclaration(
                  [t.importDefaultSpecifier(t.identifier(specifier.local.name))],
                  t.stringLiteral(`${PACKAGE}/icons/${file}`),
                ),
              );
            }
            if (single.length === 0) continue;
            changed = true;
            if (kept.length) {
              node.specifiers = kept;
              statement.insertAfter(single);
            } else {
              statement.replaceWithMultiple(single);
            }
          }
          // The plugins after this one (TypeScript's unused-import pass, the
          // compiler) read bindings, so they must see the new imports.
          if (changed) program.scope.crawl();
        },
      },
    },
  };
};

module.exports.readIconFiles = readIconFiles;
