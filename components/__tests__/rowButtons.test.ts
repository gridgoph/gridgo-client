import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as ts from "typescript";

/**
 * On a phone a shared button with no width of its own takes its whole row and squeezes the text
 * beside it out of sight (rel731 A-48). Expo web and Jest lay it out correctly, so this reads the
 * source: in a `flex-row`, a button says `hug`, or how wide it is.
 */
const BUTTONS = new Set(["PrimaryButton", "SecondaryButton", "DangerButton"]);
const SIZED = /(?<![\w-])(flex-1|grow|w-full|w-\d|basis-)/;

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
const prop = (tag: Tag, name: string) =>
  tag.attributes.properties.find((entry) => ts.isJsxAttribute(entry) && entry.name.getText() === name)?.getText() ?? "";

function unsized(path: string): string[] {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node, row: boolean) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = ts.isJsxElement(node) ? node.openingElement : node;
      const name = tag.tagName.getText();
      if (row && BUTTONS.has(name) && !prop(tag, "hug") && !prop(tag, "icon") && !SIZED.test(prop(tag, "className")))
        found.push(`${path}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      const inRow = /\bflex-row\b/.test(prop(tag, "className"));
      ts.forEachChild(node, (child) => visit(child, child === tag ? false : inRow));
      return;
    }
    ts.forEachChild(node, (child) => visit(child, row));
  };
  visit(file, false);
  return found;
}

/** These rows turn into a column whenever this button is in them, or name the width in a variable. */
const CHECKED = ["components/application/ApplicationParts.tsx"];

it("every shared button in a row hugs its label or names its width", () => {
  const files = execSync("git ls-files 'app/*.tsx' 'components/*.tsx'", { encoding: "utf8" }).trim().split("\n");
  const found = files.filter((path) => !path.includes("__tests__") && !CHECKED.includes(path)).flatMap(unsized);
  expect(found).toEqual([]);
});
