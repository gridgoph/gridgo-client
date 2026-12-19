import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { transformSync } from "@babel/core";

/**
 * Only the icons the app draws are bundled. An icon import written the
 * ordinary way is rewritten at build time to the package's per-icon entry
 * (`scripts/babel-lucide-icons.js`); the package's one entry file requires
 * all 1,756 icons the first time anything asks for one.
 *
 * These hold the three things that would quietly bring the whole set back:
 * the rewrite no longer applying, an import the rewrite cannot place, and a
 * per-icon entry that is not the component the package entry exports.
 */

const root = join(__dirname, "..");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- a build script, CommonJS on purpose
const plugin = require("../scripts/babel-lucide-icons.js") as ((...args: unknown[]) => unknown) & {
  readIconFiles: () => Map<string, string>;
};

function rewrite(code: string): string {
  const result = transformSync(code, {
    configFile: false,
    babelrc: false,
    filename: join(root, "components/Sample.tsx"),
    parserOpts: { plugins: ["typescript", "jsx"] },
    plugins: [plugin],
  });
  return result?.code ?? "";
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("icon imports", () => {
  it("rewrites named icons to their own entry and keeps the local names", () => {
    const out = rewrite(
      [
        'import { Check, ChevronRight as Arrow, XIcon } from "lucide-react-native";',
        "export const icons = [Check, Arrow, XIcon];",
      ].join("\n"),
    );
    expect(out).toContain('import Check from "lucide-react-native/icons/check";');
    expect(out).toContain('import Arrow from "lucide-react-native/icons/chevron-right";');
    expect(out).toContain('import XIcon from "lucide-react-native/icons/x";');
    expect(out).not.toMatch(/from "lucide-react-native";/);
  });

  it("leaves types and anything it cannot place on the package entry", () => {
    const out = rewrite(
      [
        'import { type LucideIcon, Check, createLucideIcon } from "lucide-react-native";',
        'import type { LucideProps } from "lucide-react-native";',
        'import * as All from "lucide-react-native";',
        "export const a: LucideIcon = Check;",
        "export const b = (props: LucideProps) => [createLucideIcon, All, props];",
      ].join("\n"),
    );
    expect(out).toContain('import Check from "lucide-react-native/icons/check";');
    expect(out).toContain('import { type LucideIcon, createLucideIcon } from "lucide-react-native";');
    expect(out).toContain('import type { LucideProps } from "lucide-react-native";');
    expect(out).toContain('import * as All from "lucide-react-native";');
  });

  it("places every icon the app imports, so no screen loads the whole set", () => {
    const table = plugin.readIconFiles();
    const unplaced: string[] = [];
    for (const dir of ["app", "components", "hooks", "lib", "store", "constants"]) {
      for (const file of sourceFiles(join(root, dir))) {
        const source = readFileSync(file, "utf8");
        if (/import\s+\*\s+as\s+\w+\s+from\s+["']lucide-react-native["']/.test(source)) {
          unplaced.push(`${file}: namespace import`);
        }
        for (const match of source.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']lucide-react-native["']/g)) {
          if (match[1]) continue;
          for (const raw of match[2].split(",")) {
            const specifier = raw.trim();
            if (!specifier || specifier.startsWith("type ")) continue;
            const name = specifier.split(/\s+as\s+/)[0].trim();
            if (!table.has(name)) unplaced.push(`${file}: ${name}`);
          }
        }
      }
    }
    expect(unplaced).toEqual([]);
  });

  it("gives the same component the package entry exports", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- comparing two module entries
    const whole = require("lucide-react-native") as Record<string, unknown>;
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- comparing two module entries
    const check = require("lucide-react-native/icons/check") as unknown;
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- comparing two module entries
    const circleCheckBig = require("lucide-react-native/icons/circle-check-big") as unknown;
    expect(check).toBe(whole.Check);
    // An older name the package still exports for the same drawing.
    expect(circleCheckBig).toBe(whole.CheckCircle);
  });
});
