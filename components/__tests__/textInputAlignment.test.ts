import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";

/**
 * A text input's alignment goes in `style`, never in its `className`.
 *
 * On a phone react-native-css 3.0.7 moves `textAlign` from a TextInput's
 * classes to a prop with a mapping it cannot read (`textAlign: true`), and the
 * screen dies with "undefined is not a function". The web and ordinary Jest
 * tests never run that code, so this reads the sources.
 * `TextInput.nativeAlignment.test.tsx` runs the library code itself.
 */
const root = join(__dirname, "../..");
const ALIGNED = /^(?:text-(?:left|center|right|justify|start|end)|\[text-align:.+\])$/;

/** `@utility` blocks in global.css whose rules, or the utilities they apply, align text. */
function alignedUtilities(css: string): Set<string> {
  const bodies = [...css.matchAll(/@utility\s+([\w-]+)\s*\{([^}]*)\}/g)].map(([, name, body]) => ({ name, body }));
  const found = new Set<string>();
  for (let before = -1; before !== found.size;) {
    before = found.size;
    for (const { name, body } of bodies) {
      const applied = [...body.matchAll(/@apply\s+([^;]+);/g)].flatMap(([, list]) => list.split(/\s+/));
      if (/text-align\s*:/.test(body) || applied.some((token) => isAligned(token, found))) found.add(name);
    }
  }
  return found;
}

/** The class without its variants (`dark:`, `sm:`) or importance mark. */
function isAligned(token: string, utilities: Set<string>): boolean {
  const base = token.replace(/^(?:[\w-]+(?:\[[^\]]*\])?:)+(?!.*\]$)/, "").replace(/^!|!$/g, "");
  return ALIGNED.test(base) || utilities.has(base);
}

/** Every problem with a text input's classes in one source file. */
function problems(fileName: string, source: string, utilities: Set<string>): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const constants = new Map<string, ts.Expression>();
  const inputs = new Set(["TextInput"]);
  const found: string[] = [];

  const each = (node: ts.Node, visit: (node: ts.Node) => void) => {
    visit(node);
    node.forEachChild((child) => each(child, visit));
  };
  each(file, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      constants.set(node.name.text, node.initializer);
      // `const Input = Animated.createAnimatedComponent(TextInput)`
      if (/\bTextInput\b/.test(node.initializer.getText()) && /^[A-Z]/.test(node.name.text) && !/[<{]/.test(node.initializer.getText())) inputs.add(node.name.text);
    }
    if (ts.isImportSpecifier(node) && node.propertyName?.text === "TextInput") inputs.add(node.name.text);
  });

  const readClasses = (node: ts.Node, at: string, seen: Set<string>): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      for (const token of node.text.split(/\s+/)) if (isAligned(token, utilities)) found.push(`${at} ${token}`);
      return;
    }
    if (ts.isConditionalExpression(node)) {
      readClasses(node.whenTrue, at, seen);
      readClasses(node.whenFalse, at, seen);
      return;
    }
    if (ts.isIdentifier(node)) {
      if (seen.has(node.text)) return;
      const value = constants.get(node.text);
      // A class handed in from outside cannot be checked here: the input must not take one.
      if (value) readClasses(value, at, new Set(seen).add(node.text));
      else found.push(`${at} className from "${node.text}"`);
      return;
    }
    node.forEachChild((child) => readClasses(child, at, seen));
  };

  each(file, (node) => {
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
    const tag = node.tagName.getText();
    if (!inputs.has(tag.split(".").pop() as string)) return;
    const at = `${fileName}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    for (const attribute of node.attributes.properties) {
      if (ts.isJsxSpreadAttribute(attribute)) found.push(`${at} spreads props that may carry a className`);
      else if (attribute.name.getText() === "className" && attribute.initializer) readClasses(attribute.initializer, at, new Set());
    }
  });
  return found;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return entry === "__tests__" ? [] : sourceFiles(path);
    return /\.tsx$/.test(entry) ? [path] : [];
  });
}

const utilities = alignedUtilities(readFileSync(join(root, "global.css"), "utf8"));

it("aligns no text input through its className", () => {
  const files = ["app", "components", "hooks", "lib"].flatMap((dir) => sourceFiles(join(root, dir)));
  expect(files.filter((file) => /<TextInput\b/.test(readFileSync(file, "utf8"))).length).toBeGreaterThan(15);
  expect(files.flatMap((file) => problems(relative(root, file), readFileSync(file, "utf8"), utilities))).toEqual([]);
});

it.each([
  ["a plain class", `<TextInput className="gg-field text-center" />`],
  ["a variant", `<TextInput className="dark:text-right" />`],
  ["an important class", `<TextInput className="!text-left" />`],
  ["an arbitrary value", `<TextInput className="[text-align:center]" />`],
  ["one side of a condition", `<TextInput className={on ? "h-12" : "h-12 text-end"} />`],
  ["a template", "<TextInput className={`h-12 ${on ? \"text-center\" : \"\"}`} />"],
  ["a constant", `const shell = on ? "text-center" : "h-12"; const view = <TextInput className={shell} />`],
  ["a class passed in", `function Field({ className }) { return <TextInput className={className} /> }`],
  ["spread props", `<TextInput {...props} />`],
  ["a renamed import", `import { TextInput as Box } from "react-native"; const view = <Box className="text-center" />`],
  ["an animated input", `const Box = Animated.createAnimatedComponent(TextInput); const view = <Box className="text-center" />`],
])("catches %s", (_name, source) => {
  expect(problems("sample.tsx", source, new Set())).toHaveLength(1);
});

it("catches a shared class from global.css that aligns text, directly or through another", () => {
  const css = `@utility gg-code { @apply h-12 text-center; } @utility gg-code-big { @apply gg-code; } @utility gg-raw { text-align: right; }`;
  expect([...alignedUtilities(css)].sort()).toEqual(["gg-code", "gg-code-big", "gg-raw"]);
  expect(problems("sample.tsx", `<TextInput className="gg-code-big" />`, alignedUtilities(css))).toHaveLength(1);
});

it("leaves sizes, colours and alignment in style alone", () => {
  expect(problems("sample.tsx", `<TextInput className="gg-field text-body-lg text-text-primary" style={{ textAlign: "center" }} />`, utilities)).toEqual([]);
});
