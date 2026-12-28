import { readFileSync, statSync } from "fs";
import { join } from "path";

/**
 * Over-the-air updates (EAS Update): the app config that makes a build take
 * them safely, and the workflows that build, record and publish.
 *
 * The rules themselves (channels, runtime tags, the publish decision) are
 * tested in scripts/ota-update.test.mjs. This pins the wiring around them,
 * as text, for the same reason as releaseWorkflow.test.ts: no YAML parser is
 * a declared dependency, and none of these workflows can run here.
 */

const root = join(__dirname, "..");
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");

const app = JSON.parse(read("app.json")).expo as {
  runtimeVersion: unknown;
  updates: { url: string; checkAutomatically: string; fallbackToCacheTimeout: number; requestHeaders?: unknown };
  extra: { eas: { projectId: string } };
};
const eas = JSON.parse(read("eas.json")) as { build: { production: { channel: string } } };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fingerprint = require("../fingerprint.config.js") as {
  sourceSkips: string[];
  ignorePaths: string[];
  fileHookTransform: (source: { type: string; id?: string; filePath?: string }, chunk: string | Buffer | null) => string | Buffer | null;
};
const ota = read(".github", "workflows", "ota-update.yml");
const android = read(".github", "workflows", "android-release.yml");
const ios = read(".github", "workflows", "ios-testflight.yml");
const readme = read("README.md");

/** One named step of a workflow, up to the next step or job. */
function step(workflow: string, name: string): string {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  if (start === -1) throw new Error(`workflow has no step "${name}"`);
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => /^ {6}- /.test(line) || /^ {0,2}\S/.test(line));
  return [lines[start], ...rest.slice(0, next === -1 ? undefined : next)].join("\n");
}

describe("app config", () => {
  it("ties every update to the native fingerprint of the build it reaches", () => {
    expect(app.runtimeVersion).toEqual({ policy: "fingerprint" });
  });

  it("asks this project's EAS Update and never holds a launch for the network", () => {
    expect(app.updates.url).toBe(`https://u.expo.dev/${app.extra.eas.projectId}`);
    expect(app.updates.checkAutomatically).toBe("ON_LOAD");
    // 0: launch from what is on the phone at once; a downloaded update is
    // used from the next launch.
    expect(app.updates.fallbackToCacheTimeout).toBe(0);
  });

  it("leaves the channel to each build, out of the shared config and the fingerprint", () => {
    expect(app.updates.requestHeaders).toBeUndefined();
    expect(eas.build.production.channel).toBe("production");
  });

  it("keeps per-build stamps out of the runtime fingerprint and nothing native", () => {
    expect([...fingerprint.sourceSkips].sort()).toEqual(
      ["ExpoConfigExtraSection", "ExpoConfigVersions", "PackageJsonScriptsAll"].sort(),
    );
    // Only the iPhone's scene switch, which the iPhone hash gets back below.
    expect(fingerprint.ignorePaths).toEqual([
      "plugins/withIosSceneSupport.js",
      "node_modules/expo-build-properties/**/*",
    ]);
  });

  it("counts the iPhone's scene switch in the iPhone runtime and not in Android's", () => {
    const hook = fingerprint.fileHookTransform;
    const config = (plugins: unknown[]) => JSON.stringify({ name: "GRIDGO", plugins });
    // Both platforms hash the app config, so it must read as if the switch were not there.
    expect(hook({ type: "contents", id: "expoConfig" }, config(["a", "./plugins/withIosSceneSupport", ["b", {}]]))).toBe(
      config(["a", ["b", {}]]),
    );
    expect(hook({ type: "contents", id: "expoAutolinkingConfig:ios" }, "{}")).toContain("enableSceneSupport: true");
    expect(hook({ type: "contents", id: "expoAutolinkingConfig:android" }, "{}")).toBe("{}");
    // Every other file is hashed as it is.
    const bytes = Buffer.from([0xff, 0x00, 0xfe]);
    expect(hook({ type: "file", filePath: "eas.json" }, bytes)).toBe(bytes);
    expect(hook({ type: "file", filePath: "eas.json" }, null)).toBeNull();
  });
});

describe("ota-update.yml", () => {
  it("runs after a successful release from a push to main, or by hand", () => {
    const on = ota.slice(ota.indexOf("\non:"), ota.indexOf("\nconcurrency:"));
    const releaseName = /^name: (.+)$/m.exec(android)![1];
    expect(on).toContain(`workflows: [${releaseName}]`);
    expect(on).toMatch(/types: \[completed\]\n\s+branches: \[main\]/);
    expect(on).toMatch(/workflow_dispatch:/);
    expect(on).not.toMatch(/\bpush:|pull_request|schedule:/);
    expect(ota).toContain("github.event.workflow_run.event == 'push' && github.event.workflow_run.conclusion == 'success'");
  });

  it("is a dry run by hand unless told otherwise, and publishes by hand only from main", () => {
    expect(ota).toMatch(/dry_run:\n\s+description: .+\n\s+type: boolean\n\s+default: true/);
    const release = step(ota, "Find the release");
    expect(release).toContain('dry_run=false');
    expect(release).toContain('if [ "$dry_run" != "true" ] && [ "$GITHUB_REF" != "refs/heads/main" ]; then');
    expect(step(ota, "Publish")).toContain("if: steps.plan.outputs.publish == 'true' && steps.release.outputs.dry_run != 'true'");
  });

  it("publishes the release's own commit, stamped with its build number", () => {
    expect(ota).toContain("ref: ${{ steps.release.outputs.sha }}");
    for (const name of ["Bundle and verify", "Publish"]) {
      expect(step(ota, name)).toContain("GRIDGO_BUILD_NUMBER: ${{ steps.release.outputs.number }}");
    }
  });

  it("decides before it bundles and bundles before it publishes", () => {
    const order = ["Stage the Firebase files", "Decide where the release may go", "Bundle and verify", "Publish"].map(
      (name) => ota.indexOf(`- name: ${name}`),
    );
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(step(ota, "Bundle and verify")).toContain("if: steps.plan.outputs.publish == 'true'");
  });

  it("verifies the bundle it uploads, and the Play channel alone carries the Play distribution", () => {
    const bundle = step(ota, "Bundle and verify");
    expect(bundle).toContain('npx expo export --output-dir "$dir" --dump-sourcemap --dump-assetmap --platform "$platform"');
    expect(bundle).toContain('scripts/verify-update-bundle.sh "$dir" "$platform"');
    expect(bundle).toMatch(/if \[ "\$channel" = "production-play" \]; then\n\s+export EXPO_PUBLIC_APP_DISTRIBUTION=play\n\s+else\n\s+unset EXPO_PUBLIC_APP_DISTRIBUTION/);
    const publish = step(ota, "Publish");
    expect(publish).toContain("--skip-bundler");
    expect(publish).toContain('node scripts/ota-update.mjs published "$result" "$channel"');
  });

  it("runs the bundle verifier as a program, so it must stay executable", () => {
    expect(statSync(join(root, "scripts", "verify-update-bundle.sh")).mode & 0o111).not.toBe(0);
  });

  it("publishes each platform without the other platform's Firebase file", () => {
    const publish = step(ota, "Publish");
    expect(publish).toContain('[ "$platform" = "android" ] && other=GOOGLE_SERVICE_INFO_PLIST');
    expect(publish).toContain('env -u "$other" npx --yes "$EAS_CLI" update --channel "$channel" --platform "$platform"');
  });

  it("needs no new secret and touches no store, track or signing key", () => {
    const secrets = new Set([...ota.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]));
    expect([...secrets].sort()).toEqual(
      [
        "EXPO_PUBLIC_API_URL",
        "EXPO_PUBLIC_CARTO_API_KEY",
        "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY",
        "EXPO_TOKEN",
        "GOOGLE_SERVICES_JSON_BASE64",
        "GOOGLE_SERVICE_INFO_PLIST_BASE64",
      ].sort(),
    );
    expect(ota).not.toMatch(/eas[- ]cli[^\n]*\b(submit|build)\b/);
    expect(ota).not.toMatch(/KEYSTORE|PLAY_SERVICE_ACCOUNT|ASC_|altool/);
    expect(ota).toMatch(/permissions:\n\s+contents: read\n\s+actions: read/);
    expect(ota).toContain("cancel-in-progress: false");
    expect(ota).toContain("EAS_CLI: eas-cli@24.12.1");
    expect(step(ota, "Remove the Firebase files")).toContain("if: always()");
  });
});

describe("store builds carry a channel and record their runtime", () => {
  it("the Android build sets its channel after prebuild and before Gradle", () => {
    const at = (name: string) => android.indexOf(`- name: ${name}`);
    expect(at("Generate the android project")).toBeLessThan(at("Point the build at its update channel"));
    expect(at("Point the build at its update channel")).toBeLessThan(at("Build the release APK"));
    expect(step(android, "Point the build at its update channel")).toContain(
      'node scripts/ota-update.mjs set-android-channel android/app/src/main/AndroidManifest.xml "$channel"',
    );
  });

  it("every run that could change it proves both Android builds carry the commit's runtime", () => {
    const check = android.slice(android.indexOf("\n  check:"), android.indexOf("\n  apk:"));
    expect(check).toContain("- name: Check the Android builds carry this commit's update runtime");
    expect(check).toContain("run: scripts/check-update-runtime.sh");
    expect(check).toMatch(/uses: actions\/setup-java@v4\n\s+with:\n\s+distribution: temurin\n\s+java-version: "17"/);
    expect(check).not.toMatch(/secrets\./);

    // Only a pull request into dev may leave a check out, and the bundling
    // inside this one then runs on its own.
    const scope = step(android, "Choose the checks this pull request needs");
    expect(scope).toContain("if: github.event_name == 'pull_request' && github.base_ref == 'dev'");
    expect(scope).toContain("run: node scripts/ci-scope.mjs");
    expect(check.match(/^ +(?:- )?if: .*$/gm)?.map((line) => line.replace(/^[ -]+if: /, ""))).toEqual([
      "github.event_name == 'pull_request' && github.base_ref == 'dev'",
      "steps.scope.outputs.skip_tests != 'true'",
      "steps.scope.outputs.skip_tests != 'true'",
      "steps.scope.outputs.skip_runtime != 'true'",
      "steps.scope.outputs.skip_runtime != 'true'",
      "steps.scope.outputs.skip_runtime == 'true'",
    ]);
    for (const name of ["Typecheck", "Unit tests"]) {
      expect(step(android, name)).toContain("if: steps.scope.outputs.skip_tests != 'true'");
    }
    expect(step(android, "Check the JavaScript bundles for Android")).toContain("run: scripts/check-android-bundle.sh");
    expect(statSync(join(root, "scripts", "check-android-bundle.sh")).mode & 0o111).not.toBe(0);

    const script = read("scripts", "check-update-runtime.sh");
    expect(statSync(join(root, "scripts", "check-update-runtime.sh")).mode & 0o111).not.toBe(0);
    // The same writes as the release job, in the same order, then the Gradle
    // task that stamps the runtime, compared with the update workflow's value.
    const order = [
      "node scripts/ota-update.mjs runtime android",
      "npx expo prebuild --platform android --clean --no-install",
      "node scripts/ota-update.mjs set-android-channel android/app/src/main/AndroidManifest.xml",
      "org.gradle.jvmargs=-Xmx6g",
      "./gradlew :app:createReleaseUpdatesResources",
    ];
    const at = order.map((text) => script.indexOf(text));
    expect(at).not.toContain(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(script).toContain('EXPO_UPDATES_FINGERPRINT_OVERRIDE="${fixed[$name]}"');
    // Every build's runtime is fixed before the first Gradle run rewrites
    // node_modules, as on each release build's fresh runner.
    expect(script.indexOf("# 2. Every build's runtime, before any Gradle run.")).toBeLessThan(
      script.indexOf("# 3. What Gradle writes"),
    );
    expect(script).toContain('builds=("APK|101|false" "Play bundle|102|true")');
    expect(script).toContain("EXPO_PUBLIC_APP_DISTRIBUTION=play");
  });

  it("the Android build fixes its runtime before Gradle writes into node_modules", () => {
    const at = (name: string) => android.indexOf(`- name: ${name}`);
    // The commit's runtime, on the clean checkout with the Firebase file.
    expect(at("Stage the Firebase config")).toBeLessThan(at("Compute this commit's update runtime"));
    expect(at("Compute this commit's update runtime")).toBeLessThan(at("Generate the android project"));
    expect(step(android, "Compute this commit's update runtime")).toContain(
      'runtime="$(node scripts/ota-update.mjs runtime android)"',
    );
    // The build's runtime, after every write and before Gradle.
    expect(at("Point the build at its update channel")).toBeLessThan(at("Fix the update runtime before Gradle runs"));
    expect(at("Fix the update runtime before Gradle runs")).toBeLessThan(at("Build the release APK"));
    expect(at("Fix the update runtime before Gradle runs")).toBeLessThan(at("Build the Play bundle"));
    for (const build of ["Build the release APK", "Build the Play bundle"]) {
      const body = step(android, build);
      expect(body).toContain("EXPO_UPDATES_FINGERPRINT_OVERRIDE: ${{ steps.build-runtime.outputs.runtime }}");
      expect(body).toContain('if [ -z "${EXPO_UPDATES_FINGERPRINT_OVERRIDE:-}" ]; then');
    }
    // Compared with the clean checkout's value, never recomputed after Gradle.
    const read = step(android, "Read the update runtime");
    expect(read).toContain("EXPECTED: ${{ steps.commit-runtime.outputs.runtime }}");
    expect(read).not.toContain("ota-update.mjs runtime android");
  });

  it("the Android build reads the runtime from the file it built and records it last", () => {
    const read = step(android, "Read the update runtime");
    expect(read).toContain("continue-on-error: true");
    expect(read).toContain("app-release.aab");
    expect(read).toContain("app-release.apk");
    expect(read).toContain('node scripts/ota-update.mjs build-runtime "$ARCHIVE"');
    const record = step(android, "Record the update runtime");
    expect(record).toContain("if: steps.channel.outputs.channel != 'preview'");
    expect(record).toContain('git push origin "$GITHUB_SHA:refs/tags/$tag"');
    expect(android.indexOf("- name: Record the update runtime")).toBeGreaterThan(
      android.indexOf("- name: Record What's new under the released version"),
    );
    expect(android).toContain("run: node --test scripts/ota-update.test.mjs");
  });

  it("the iPhone build reads channel and runtime from the IPA and records them in a job of its own", () => {
    const read = step(ios, "Read the update channel and runtime");
    expect(read).toContain("continue-on-error: true");
    expect(read).toContain("EXUpdatesRequestHeaders.expo-channel-name");
    expect(read).toContain('node scripts/ota-update.mjs build-runtime "$IPA"');
    expect(ios.indexOf("- name: Read the update channel and runtime")).toBeLessThan(
      ios.indexOf("- name: Upload to TestFlight"),
    );
    const job = ios.slice(ios.indexOf("\n  record-runtime:"));
    expect(job).toMatch(/needs: testflight\n\s+if: inputs\.submit_to_testflight/);
    expect(job).toMatch(/permissions:\n\s+contents: write/);
    expect(ios.slice(0, ios.indexOf("\n  record-runtime:"))).toMatch(/^permissions:\n {2}contents: read$/m);
  });
});

describe("README", () => {
  it("documents when an update is allowed, how to publish and how to roll back", () => {
    const section = readme.slice(readme.indexOf("## Releasing a fix over the air"));
    expect(section.length).toBeGreaterThan(100);
    for (const text of ["primary purpose", "dry_run", "update:republish", "update:roll-back-to-embedded", "fingerprint"]) {
      expect(section).toContain(text);
    }
  });
});
