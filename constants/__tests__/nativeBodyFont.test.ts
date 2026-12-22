/** @jest-environment node */
import { readFileSync } from "fs";
import { createRequire } from "module";
import { join } from "path";

import { fontFamily } from "@/constants/fonts";

type Conditions = [string, string, string][];
type Compiled = { vr?: [string, [string, Conditions?][]][]; s?: [string, unknown][] };

const root = join(__dirname, "../..");
const file = join(root, "global.css");
const load = createRequire(file);

/** The stylesheet as Metro builds it for phones: Tailwind first, then NativeWind's native compiler. */
async function nativeStyles(): Promise<Compiled> {
  const tailwindEntry = load.resolve("@tailwindcss/postcss");
  const tailwind = load("@tailwindcss/postcss");
  const postcss = createRequire(tailwindEntry)("postcss");
  const { compile } = load("react-native-css/compiler");
  const built = await postcss([tailwind({ base: root, optimize: false })]).process(readFileSync(file, "utf8"), { from: file });
  return compile(built.css, { filename: file }).stylesheet();
}

// NativeWind's own theme names the system font for each phone, and once won over
// ours: body text was San Francisco and Roboto while the web showed Satoshi.
describe("body text on a phone", () => {
  let styles: Compiled;
  beforeAll(async () => {
    styles = await nativeStyles();
  }, 60_000);

  it.each(["ios", "android"])("is set in Satoshi on %s", (platform) => {
    const values = styles.vr?.find(([name]) => name === "font-sans")?.[1] ?? [];
    // The first value whose platform matches is the one a phone uses.
    const used = values.find(([, when]) => !when || when.every(([, , wanted]) => wanted === platform));
    expect(used?.[0]).toBe(fontFamily.regular);
  });

  it("is what body, caption and tab labels read", () => {
    const rules = new Map(styles.s ?? []);
    for (const name of ["text-body-lg", "text-body", "text-caption", "text-nav"]) {
      expect(JSON.stringify(rules.get(name))).toContain("font-sans");
    }
  });
});
