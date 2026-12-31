import { spawnSync } from "child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { crc32, deflateSync } from "zlib";

import { colors } from "@/constants/theme";
import { ENGULF_OFFSET, HOLD_GIVE_MS, HOLD_MS, LEAD_IN, SOUND_WAIT_MS, WORDMARK_MS, WORDMARK_OFFSET } from "@/lib/brandIntroTiming";

/**
 * The temporary iPhone simulator check. It can only run on a Mac, so what
 * keeps it harmless is asserted here as text, and its two plain scripts are
 * run. Parsed as text for the reason given in releaseWorkflow.test.ts.
 */

const BRANCH = "qa/ios-simulator-client";
const SCREENS = ["app/(auth)/welcome.tsx", "app/(auth)/login.tsx"];

const root = join(__dirname, "..");
const folder = join(root, "qa", "ios-simulator");
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");
const workflow = read(".github", "workflows", "qa-ios-simulator.yml");
const code = workflow.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
const script = read("qa", "ios-simulator", "run.sh");
const setting = (name: string) => new RegExp(`^ {6}${name}: (.+)$`, "m").exec(code)![1];

type Block = [x: number, y: number, width: number, height: number, colour: string];

/** An iPhone 17 screenshot: a page colour and blocks placed in points from the middle. */
function screenshot(page: string, blocks: Block[] = []): Buffer {
  const [width, height] = [1206, 2622];
  const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from(rgb(page)))]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  for (const [x, y, wide, tall, colour] of blocks) {
    const line = Buffer.alloc(wide * 9, Buffer.from(rgb(colour)));
    for (let at = 0; at < tall * 3; at++) {
      line.copy(raw, (height / 2 + y * 3 + at) * row.length + 1 + (width / 2 + x * 3) * 3);
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const named = Buffer.concat([Buffer.from(type), body]);
    const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(body.length);
    check.writeUInt32BE(crc32(named));
    return Buffer.concat([size, named, check]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

const FIELD = colors.light.brandLogo;
const INK = colors.light.actionYellowOn;
const GO = colors.light.previewGo;
/** Six letters as strokes: four of GRID, then two of GO. */
const word = (grid: string, go: string) => screenshot(FIELD,
  [-115, -75, -40, -10, 30, 75].map((x, letter): Block => [x, -17, 13, 34, letter < 4 ? grid : go]));
const dots = (theme: "light" | "dark", page: string = colors[theme].canvas) => screenshot(page,
  [0, 1, 2, 3, 4, 5, 6, 7, 8].map((cell): Block => [
    -38 + (cell % 3) * 28, -38 + Math.floor(cell / 3) * 28, 20, 20,
    cell === 2 ? FIELD : colors[theme][cell % 3 < 2 ? "accent" : "textMuted"],
  ]));
const SHOTS = {
  "dots-light": dots("light"), "dots-dark": dots("dark"), held: word(INK, GO), field: screenshot(FIELD),
  splash: screenshot("#111111", [[-90, -90, 180, 180, FIELD]]), "home-screen": screenshot("#3366AA"),
};

describe("qa-ios-simulator.yml", () => {
  it("runs only for a push to its own branch", () => {
    const on = code.slice(code.indexOf("\non:"), code.indexOf("\npermissions:")).trim();
    expect(on).toBe(`on:\n  push:\n    branches: [${BRANCH}]`);
    expect(code).toContain(`if: github.event_name == 'push' && github.ref == 'refs/heads/${BRANCH}'`);
    expect(setting("QA_BRANCH")).toBe(BRANCH);
  });

  it("reads the code and nothing else", () => {
    expect(code.match(/permissions:/g)).toHaveLength(1);
    expect(code).toContain("permissions:\n  contents: read\n");
    expect(code).toContain("persist-credentials: false");
    expect(code).not.toMatch(/secrets\.|vars\.|github\.token|GITHUB_TOKEN/);
    expect(code).toMatch(/^ {4}timeout-minutes: 80$/m);
  });

  it("keeps only pictures and the summary, for a few days", () => {
    expect(code.match(/upload-artifact/g)).toHaveLength(1);
    const kept = code.slice(code.indexOf("path: |"), code.indexOf("retention-days"));
    expect(kept.match(/runner\.temp.*/g)).toEqual([
      "runner.temp }}/qa-out/*.png",
      "runner.temp }}/qa-out/summary.md",
    ]);
    expect(code).toContain("retention-days: 3");
  });

  it("looks for this app, and for words its screens still show", () => {
    const app = JSON.parse(read("app.json")).expo;
    expect(setting("QA_APP_NAME")).toBe(app.name);
    expect(setting("QA_BUNDLE_ID")).toBe(app.ios.bundleIdentifier);
    const [welcome, signIn] = SCREENS.map((path) => read(path));
    expect(welcome).toContain(setting("QA_WELCOME_TEXT"));
    expect(welcome).toContain(setting("QA_SIGN_IN_BUTTON"));
    expect(signIn).toContain(setting("QA_SIGN_IN_TEXT"));
  });
});

describe("the simulator scripts", () => {
  it("carry no real key or address", () => {
    const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    const text = files.map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8")).join("\n") + workflow;
    expect(text).not.toMatch(/[ps]k_(test|live)_[A-Za-z0-9]/);
    expect(text.match(/https?:\/\/[^\s"'`)]+/g)).toEqual(["https://api.qa.invalid"]);
    expect(script).toContain("'clerk.qa.invalid$' | base64");
  });

  it("set only light or dark, and leave launching, tapping and screenshots to the Xcode tests", () => {
    const used = [...script.matchAll(/^[^#\n]*?simctl (\w+)/gm)].map((match) => match[1]);
    expect([...new Set(used)].sort()).toEqual(["bootstatus", "create", "delete", "get_app_container", "install", "list", "shutdown", "ui"]);
    // A theme set from inside the test was never confirmed, so a light phone looked like a light app.
    expect(read("qa", "ios-simulator", "SimulatorQATests.swift")).not.toContain("XCUIDevice.shared.appearance");
  });

  it.each([
    ["off a GitHub Mac", { GITHUB_ACTIONS: "" }, "GitHub-hosted Mac only"],
    ["on dev", { GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/dev", QA_BRANCH: BRANCH }, `${BRANCH} only`],
  ])("refuse to run %s", (_name, env, message) => {
    const run = spawnSync("bash", [join(folder, "run.sh"), "build"], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, ...env } as unknown as NodeJS.ProcessEnv,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(message);
  });

  describe("collect.mjs", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
    const all = ["phone-light", "welcome-light", "sign-in-light"];
    let work: string;
    beforeEach(() => { work = mkdtempSync(join(tmpdir(), "qa-ios-")); });
    afterEach(() => rmSync(work, { recursive: true, force: true }));

    function collect(names: string[], extra: [string, Buffer][] = []) {
      const from = join(work, "from");
      const to = join(work, "to");
      mkdirSync(from);
      mkdirSync(to);
      const files: [string, Buffer][] = [...names.map((name): [string, Buffer] => [`${name}_0_ABC.png`, png]), ...extra];
      const attachments = files.map(([name, body], index) => {
        writeFileSync(join(from, `${index}.bin`), body);
        return { exportedFileName: `${index}.bin`, suggestedHumanReadableName: name };
      });
      writeFileSync(join(from, "manifest.json"), JSON.stringify([{ attachments }]));
      const run = spawnSync(process.execPath, [join(folder, "collect.mjs"), from, to, "light"], { encoding: "utf8" });
      return { status: run.status, kept: readdirSync(to).sort() };
    }

    it("keeps one mode's pictures and drops everything else Xcode attached", () => {
      const result = collect(all, [["Debug description_0_ABC.txt", Buffer.from("host name")], ["failure-light_0_ABC.png", Buffer.from("text")], ["failure-dark_0_ABC.png", png]]);
      expect(result).toEqual({ status: 0, kept: all.map((name) => `${name}.png`).sort() });
    });

    it.each(all)("fails when %s is missing", (missing) => {
      expect(collect(all.filter((name) => name !== missing)).status).toBe(1);
    });
  });
});

describe("opening.mjs", () => {
  let work: string;
  beforeEach(() => { work = mkdtempSync(join(tmpdir(), "qa-ios-opening-")); });
  afterEach(() => rmSync(work, { recursive: true, force: true }));

  function pick(shots: Buffer[], theme = "light", names = shots.map((_, index) => `opening-shot-${theme}-${index}_0_ABC.png`)) {
    const [from, to] = [mkdtempSync(join(work, "from-")), mkdtempSync(join(work, "to-"))];
    const attachments = shots.map((body, index) => {
      writeFileSync(join(from, `${index}.bin`), body);
      return { exportedFileName: `${index}.bin`, suggestedHumanReadableName: names[index] };
    });
    // Xcode lists attachments in no promised order.
    writeFileSync(join(from, "manifest.json"), JSON.stringify([{ attachments: attachments.reverse() }]));
    const run = spawnSync(process.execPath, [join(folder, "opening.mjs"), from, to, theme], { encoding: "utf8" });
    expect([run.status, run.stderr]).toEqual([0, ""]);
    return { said: run.stdout, kept: readdirSync(to).sort(), file: (name: string) => readFileSync(join(to, name)) };
  }

  it.each(["light", "dark"] as const)("keeps the dots and the held word in %s, and no other screen", (theme) => {
    const start = SHOTS[`dots-${theme}`];
    const run = pick([SHOTS["home-screen"], SHOTS.splash, start, SHOTS.field, SHOTS.held, SHOTS["home-screen"]], theme);
    expect(run.kept).toEqual([`opening-dots-${theme}.png`, `opening-held-${theme}.png`]);
    expect(run.file(`opening-dots-${theme}.png`).equals(start)).toBe(true);
    expect(run.file(`opening-held-${theme}.png`).equals(SHOTS.held)).toBe(true);
    expect(run.said).toBe("seen, with yellow GO held on the yellow field (6 screenshots: 1 dots, 1 field, 1 held, 3 other, 0 unreadable)\n");
  });

  it.each([
    ["dark lettering", word(INK, INK)],
    ["GO in the field's own yellow", word(INK, FIELD)],
    ["a yellow block behind GO", screenshot(FIELD, [
      ...[-115, -75, -40, -10].map((x): Block => [x, -17, 13, 34, INK]), [20, -25, 90, 50, GO], [40, -17, 13, 34, INK],
    ])],
    ["a half-faded word", word("#8D7C39", "#FBCF2C")],
  ])("does not call %s the held frame", (_name, body) => {
    const run = pick([body]);
    expect(run.kept).toEqual(["opening-field-light.png"]);
    expect(run.said).toMatch(/^held frame not seen\. The yellow field was caught/);
  });

  it("says plainly when the screenshots missed the opening", () => {
    const run = pick([SHOTS["home-screen"], SHOTS.splash]);
    expect(run.kept).toEqual([]);
    expect(run.said).toMatch(/^held frame not seen\. The screenshots missed it, which says nothing about the animation/);
    expect(pick([]).said).toContain("(0 screenshots:");
  });

  it("does not take the other mode's page, the splash colour or a later wait for the opening dots", () => {
    expect(pick([SHOTS["dots-light"], dots("dark", "#111111")], "dark").kept).toEqual([]);
    expect(pick([SHOTS.held, SHOTS["dots-dark"]], "dark").kept).toEqual(["opening-held-dark.png"]);
  });

  it("reads only this mode's burst, and skips a picture it cannot open", () => {
    expect(pick([SHOTS.held, SHOTS.held], "light", ["opening-shot-dark-0_0_A.png", "Screenshot_0_A.png"]).kept).toEqual([]);
    const run = pick([SHOTS.held.subarray(0, 900), Buffer.from("text"), SHOTS.held]);
    expect(run.kept).toEqual(["opening-held-light.png"]);
    expect(run.said).toContain("2 unreadable");
  });

  it("takes a short burst with Xcode's public tools, apart from the required tests", () => {
    const swift = read("qa", "ios-simulator", "SimulatorQATests.swift");
    const burst = swift.slice(swift.indexOf("func photographOpening"), swift.indexOf("// MARK: Helpers"));
    expect(burst).toContain("addingTimeInterval(12)");
    expect(burst).toContain("shots.count < 80");
    expect(burst).toContain("XCUIScreen.main.screenshot()");
    expect(burst).not.toMatch(/require\(|XCTAssert|XCTFail/);
    expect(swift).toContain('testOpeningLight() throws { try photographOpening(named: "light")');
    expect(swift).toContain('testOpeningDark() throws { try photographOpening(named: "dark")');
    expect(swift).not.toMatch(/NSClassFromString|NSSelectorFromString|performSelector|value\(forKey|dlopen/);
    const guide = read("qa", "ios-simulator", "README.md");
    expect(guide).toContain("up to 12 seconds, 80 at most");
    expect(guide).toContain("A missed opening never fails the run.");
  });

  it("documents the animation's real timing", () => {
    const seconds = (ms: number) => String(ms / 1000);
    const guide = read("qa", "ios-simulator", "README.md");
    expect(guide).toContain(`| ${seconds(LEAD_IN)} to ${seconds(LEAD_IN + SOUND_WAIT_MS)} s | The first dot.`);
    expect(guide).toContain(`| +${seconds(ENGULF_OFFSET)} s | Yellow`);
    expect(guide).toContain(`| +${seconds(WORDMARK_OFFSET)} s | GRIDGO starts to fade in, and is solid ${seconds(WORDMARK_MS)} s later`);
    expect(guide).toContain(`| for ${seconds(HOLD_MS - HOLD_GIVE_MS - WORDMARK_MS)} to ${seconds(HOLD_MS - WORDMARK_MS)} s | GRIDGO held`);
  });
});

/**
 * run.sh's own test step, with Apple's tools replaced by stand-ins that
 * remember the simulator's theme. The app stand-in is pinned by its Info.plist.
 */
describe("light and dark on the simulator", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  let work: string;
  beforeEach(() => { work = mkdtempSync(join(tmpdir(), "qa-ios-run-")); });
  afterEach(() => rmSync(work, { recursive: true, force: true }));

  const TOOLS = {
    plutil: `case "$2" in
      CFBundleIdentifier) echo "$QA_BUNDLE_ID" ;; CFBundleDisplayName) echo "$QA_APP_NAME" ;;
      UIUserInterfaceStyle) echo "$FAKE_STYLE" ;; *) echo false ;; esac`,
    xcrun: `[ "$1" = simctl ] || {
      out="$7"; mkdir -p "$out"; theme="\${5##*/qa-}"; theme="\${theme%.xcresult}"; rows=""
      case "$theme" in opening-*)
        for name in home-screen "dots-\${theme#opening-}" $FAKE_OPENING; do
          n=$((\${n:--1} + 1)); cp "$FAKE/shots/$name.png" "$out/$n" || { rm -rf "$out"; exit 1; }
          rows="$rows,{\\"exportedFileName\\":\\"$n\\",\\"suggestedHumanReadableName\\":\\"opening-shot-\${theme#opening-}-\${n}_0_A.png\\"}"
        done
        echo "[{\\"attachments\\":[\${rows#,}]}]" > "$out/manifest.json"; exit 0 ;; esac
      for name in $FAKE_PICTURES; do
        cp "$FAKE/png" "$out/$name"; rows="$rows,{\\"exportedFileName\\":\\"$name\\",\\"suggestedHumanReadableName\\":\\"$name-\${theme}_0_A.png\\"}"
      done
      echo "[{\\"attachments\\":[\${rows#,}]}]" > "$out/manifest.json"; exit 0; }
      shift
      case "$1" in
        list) echo '{"runtimes":[{"isAvailable":true,"identifier":"com.apple.CoreSimulator.SimRuntime.iOS-26-2","version":"26.2","supportedDeviceTypes":[{"name":"iPhone 17","identifier":"p"}]}]}' ;;
        create) echo UDID ;;
        get_app_container) echo "$FAKE_APP" ;;
        ui) if [ -n "\${4:-}" ]; then echo "set $4" >> "$FAKE/log"; [ "$4" = "$FAKE_STUCK" ] || echo "$4" > "$FAKE/theme"; else cat "$FAKE/theme"; fi ;;
      esac`,
    xcodebuild: `case "$1" in
      test-without-building)
        for arg in "$@"; do case "$arg" in -only-testing:*) test="\${arg##*/}" ;; *.xcresult) mkdir -p "$arg" ;; esac; done
        echo "$test in $(cat "$FAKE/theme")" >> "$FAKE/log"
        [ "$test" != "$FAKE_DRIFT" ] || echo light > "$FAKE/theme"
        [ "$test" != "$FAKE_FAIL" ] || exit 65 ;;
      *) echo "Xcode 26.6" ;; esac`,
  };

  function check(fake: Partial<Record<"FAKE_STYLE" | "FAKE_STUCK" | "FAKE_DRIFT" | "FAKE_FAIL" | "FAKE_OPENING", string>> = {}) {
    const bin = join(work, "bin");
    mkdirSync(bin);
    for (const [name, body] of Object.entries(TOOLS)) {
      writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    const app = join(work, "qa-app", "Build", "Products", "Release-iphonesimulator", "App.app");
    mkdirSync(app, { recursive: true });
    writeFileSync(join(app, "main.jsbundle"), "https://api.qa.invalid");
    writeFileSync(join(app, "Expo.plist"), "");
    writeFileSync(join(work, "png"), png);
    writeFileSync(join(work, "theme"), "light\n");
    writeFileSync(join(work, "log"), "");
    mkdirSync(join(work, "shots"));
    for (const [name, body] of Object.entries(SHOTS)) writeFileSync(join(work, "shots", `${name}.png`), body);
    const settings = Object.fromEntries([...code.matchAll(/^ {6}(QA_\w+): (.+)$/gm)].map((match) => [match[1], match[2]]));
    const run = spawnSync("bash", [join(folder, "run.sh"), "test"], {
      encoding: "utf8",
      env: {
        ...settings, PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: work, QA_THEME_WAIT: "0",
        GITHUB_ACTIONS: "true", GITHUB_REF: `refs/heads/${BRANCH}`,
        FAKE: work, FAKE_APP: app, FAKE_STYLE: "Automatic", FAKE_STUCK: "", FAKE_DRIFT: "", FAKE_FAIL: "",
        FAKE_OPENING: "field held",
        FAKE_PICTURES: "phone welcome sign-in", ...fake,
      } as unknown as NodeJS.ProcessEnv,
    });
    const summary = join(work, "qa-out", "summary.md");
    expect(readdirSync(work).filter((name) => /^qa-(attachments-)?opening/.test(name))).toEqual([]);
    return {
      kept: existsSync(join(work, "qa-out")) ? readdirSync(join(work, "qa-out")).filter((name) => name.includes("opening")).sort() : [],
      status: run.status, said: run.stderr, did: readFileSync(join(work, "log"), "utf8").trim().split("\n"),
      summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
    };
  }

  it("checks the screens first and then the opening, with the simulator already in that mode", () => {
    const run = check();
    expect(run.said).toBe("");
    expect(run.status).toBe(0);
    expect(run.did).toEqual(["set light", "testLight in light", "testOpeningLight in light", "set dark", "testDark in dark", "testOpeningDark in dark"]);
    expect(run.summary).toContain("Opening animation in dark: seen, with yellow GO held");
    expect(run.kept).toEqual(["opening-dots-dark.png", "opening-dots-light.png", "opening-held-dark.png", "opening-held-light.png"]);
    expect(run.summary).toContain("Light: passed. Dark: passed.");
  });

  it.each([
    ["the held frame is missed", { FAKE_OPENING: "" }, "held frame not seen. The screenshots missed it"],
    ["only the yellow field is caught", { FAKE_OPENING: "field" }, "held frame not seen. The yellow field was caught"],
    ["its test fails", { FAKE_FAIL: "testOpeningLight" }, "seen, with yellow GO held"],
    ["its pictures cannot be exported", { FAKE_OPENING: "no-such-shot" }, "not seen. The screenshots could not be read"],
  ])("keeps the result of the screens when %s, and says so", (_name, fake, said) => {
    const run = check(fake);
    expect(run.status).toBe(0);
    expect(run.summary).toContain("Light: passed. Dark: passed.");
    expect(run.summary).toContain(`Opening animation in light: ${said}`);
  });

  it("does not let a caught opening rescue a failed mode", () => {
    const run = check({ FAKE_FAIL: "testDark" });
    expect(run.status).toBe(1);
    expect(run.summary).toContain("Light: passed. Dark: FAILED.");
    expect(run.summary).toContain("Opening animation in dark: seen");
  });

  it("blames the simulator, and never opens the app, when dark does not take", () => {
    const run = check({ FAKE_STUCK: "dark" });
    expect(run.status).toBe(1);
    expect(run.said).toContain("the simulator would not switch to dark (it says light)");
    expect(run.did).not.toContainEqual(expect.stringMatching(/^testDark/));
    expect(run.summary).toContain("Light: passed. Dark: FAILED.");
    expect(run.summary).toContain("Opening animation in dark: not tried");
  });

  it("does not count a dark test the simulator left halfway", () => {
    const run = check({ FAKE_DRIFT: "testDark" });
    expect(run.status).toBe(1);
    expect(run.said).toContain("the simulator left dark during its test");
  });

  it("still checks dark when light fails, and fails the run", () => {
    const run = check({ FAKE_FAIL: "testLight" });
    expect(run.status).toBe(1);
    expect(run.did).toContain("testDark in dark");
    expect(run.summary).toContain("Light: FAILED. Dark: passed.");
  });

  it.each(["Light", "Dark", ""])("refuses a built app pinned to %j", (style) => {
    const run = check({ FAKE_STYLE: style });
    expect(run.status).toBe(1);
    expect(run.said).toContain("does not follow the phone's light or dark setting");
    expect(run.did).toEqual([""]);
  });

  it("asks iOS to follow the phone in the app's own settings", () => {
    const { expo } = JSON.parse(read("app.json"));
    expect(expo.userInterfaceStyle).toBe("automatic");
    expect(expo.ios.userInterfaceStyle).toBeUndefined();
    expect(expo.ios.infoPlist ?? {}).not.toHaveProperty("UIUserInterfaceStyle");
  });

  it("keeps the brightness limits, and looks at the phone before the app", () => {
    const swift = read("qa", "ios-simulator", "SimulatorQATests.swift");
    expect(swift).toContain("dark ? brightness < 0.25 : brightness > 0.75");
    expect(swift).toContain('matches(brightness, dark: dark), "wrong theme: background brightness');
    expect(swift.indexOf("try checkPhone(dark: dark")).toBeLessThan(swift.indexOf("app.launch()"));
    expect(swift).toContain("testLight() throws { try openApp(dark: false");
    expect(swift).toContain("testDark() throws { try openApp(dark: true");
  });
});
