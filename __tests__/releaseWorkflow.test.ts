import { mkdtempSync, readFileSync, rmSync } from "fs";
import { execFileSync } from "child_process";
import { tmpdir } from "os";
import { join } from "path";

/**
 * The release workflow's two load-bearing properties, asserted here because
 * neither shows up in a build log.
 *
 * `EXPO_PUBLIC_*` values are inlined by Babel while the JS bundle is built, so
 * `EXPO_PUBLIC_API_URL` has to be in the environment of the command that runs
 * the bundle — the gradle build. Set on the runner beforehand, in an earlier
 * step, or exported afterwards, it does nothing at all, and the APK falls back
 * to the loopback base in `lib/api.ts`: green in CI, dead on every phone in
 * Davao. `scripts/verify-release-apk.sh` catches it against the built
 * artifact; this catches it against the workflow, before a 20-minute build.
 *
 * And a pull request must never produce a signed release build, so the job
 * that touches the signing key is fenced off from that trigger.
 *
 * Parsed as text rather than YAML: this repo has no YAML parser as a declared
 * dependency, and the questions are about which step a line sits in.
 */

const workflow = readFileSync(
  join(__dirname, "..", ".github", "workflows", "android-release.yml"),
  "utf8",
);

const verifyScript = readFileSync(
  join(__dirname, "..", "scripts", "verify-release-apk.sh"),
  "utf8",
);

/** A job body: every line from its key to the next job's key. */
function jobBody(name: string): string {
  const lines = workflow.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  if (start === -1) throw new Error(`workflow has no job "${name}"`);

  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => /^ {2}\S/.test(line));
  return (next === -1 ? rest : rest.slice(0, next)).join("\n");
}

/**
 * A job body split into its steps: blocks opening with `- ` at step indent.
 *
 * Comment lines are dropped first. A comment written above a step belongs to
 * the *previous* step's block, and prose that quotes a command must never be
 * what satisfies an assertion that the command runs.
 */
function steps(body: string): string[] {
  return body
    .split(/^ {6}- /m)
    .slice(1)
    .map((step) =>
      step
        .split("\n")
        .filter((line) => !/^\s*#/.test(line))
        .join("\n"),
    );
}

const apk = jobBody("apk");
const apkSteps = steps(apk);

const publicApiUrlEnv =
  /EXPO_PUBLIC_API_URL:\s*\$\{\{\s*secrets\.EXPO_PUBLIC_API_URL\s*\}\}/;
const clerkPublishableEnv =
  /EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY:\s*\$\{\{\s*secrets\.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY\s*\}\}/;
const cartoApiKeyEnv =
  /EXPO_PUBLIC_CARTO_API_KEY:\s*\$\{\{\s*secrets\.EXPO_PUBLIC_CARTO_API_KEY\s*\}\}/;

function stepEnv(step: string): string {
  return /\n\s+env:\n([\s\S]*?)\n\s+run:/.exec(step)?.[1] ?? "";
}

function hasReleasePublicEnv(step: string): boolean {
  const env = stepEnv(step);
  return publicApiUrlEnv.test(env) && clerkPublishableEnv.test(env) && cartoApiKeyEnv.test(env);
}

describe("the release workflow bakes its public configuration into the bundle", () => {
  it("finds the step that builds the bundle", () => {
    expect(apkSteps.filter((step) => step.includes("gradlew assembleRelease"))).toHaveLength(1);
  });

  it("sets API, Clerk, and CARTO env on config, prebuild, Gradle, and verify", () => {
    const config = apkSteps.find((step) => step.includes("expo config --type public"));
    const prebuild = apkSteps.find((step) => step.includes("expo prebuild"));
    const build = apkSteps.find((step) => step.includes("gradlew assembleRelease"));
    const verify = apkSteps.find((step) => step.includes("scripts/verify-release-apk.sh"));

    expect(config).toBeDefined();
    expect(prebuild).toBeDefined();
    expect(build).toBeDefined();
    expect(verify).toBeDefined();
    expect(hasReleasePublicEnv(config as string)).toBe(true);
    expect(hasReleasePublicEnv(prebuild as string)).toBe(true);
    expect(hasReleasePublicEnv(build as string)).toBe(true);
    expect(hasReleasePublicEnv(verify as string)).toBe(true);
    expect(build).toContain("pk_live_*");
    expect(build).toContain("EXPO_PUBLIC_CARTO_API_KEY is not set for the build step");
  });

  it("verifies the built APK rather than trusting the build", () => {
    const verify = apkSteps.findIndex((step) =>
      step.includes("scripts/verify-release-apk.sh"),
    );
    const build = apkSteps.findIndex((step) => step.includes("gradlew assembleRelease"));
    const upload = apkSteps.findIndex((step) => step.includes("upload-artifact"));

    expect(verify).toBeGreaterThan(build);
    expect(upload).toBeGreaterThan(verify);
  });

  it("destroys every credential however the job ends", () => {
    const cleanup = apkSteps.find((step) => step.includes("rm -f") && step.includes("release.jks"));
    expect(cleanup).toBeDefined();
    expect(cleanup).toMatch(/if:\s*always\(\)/);
    expect(cleanup).toContain("deploy_key");
  });
});

describe("the verify script checks the Clerk value in the built artifact", () => {
  it("requires a production Clerk publishable key", () => {
    expect(verifyScript).toMatch(/require_env EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY/);
    expect(verifyScript).toMatch(/pk_live_\*/);
    expect(verifyScript).toMatch(
      /grep -aqF -- "\$EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY"/,
    );
  });
});

describe("the verify script checks the CARTO tile URL in the built artifact", () => {
  it("requires the key and asserts host, query shape, and a quiet presence check", () => {
    expect(verifyScript).toMatch(/require_env EXPO_PUBLIC_CARTO_API_KEY/);
    expect(verifyScript).toMatch(/basemaps\.cartocdn\.com/);
    expect(verifyScript).toContain("?key=");
    expect(verifyScript).toMatch(
      /grep -aqF -- "\$EXPO_PUBLIC_CARTO_API_KEY"/,
    );
  });
});

describe("the APK reaches the captain's server only from the default branch", () => {
  const publish = apkSteps.find((step) => step.includes("upload-apk client"));

  it("uploads the built APK over the deploy key's forced command", () => {
    expect(publish).toBeDefined();
    // The bytes go on stdin; the forced command reads them server-side.
    expect(publish).toMatch(/'upload-apk client' < "\$apk"/);
  });

  it("publishes on a merge to main and on nothing else", () => {
    // A pull request cannot reach this job at all, and a manual dispatch from
    // a branch must not replace what the landing site serves.
    expect(publish).toMatch(/if:\s*github\.event_name == 'push' &&/);
  });

  it("pins the host key rather than trusting whatever answers", () => {
    expect(publish).toContain("StrictHostKeyChecking=yes");
    expect(publish).toContain("UserKnownHostsFile=");
    expect(publish).toMatch(/DEPLOY_KNOWN_HOSTS:\s*\$\{\{\s*secrets\.DEPLOY_KNOWN_HOSTS\s*\}\}/);
  });

  it("publishes only an APK that passed verification", () => {
    const verify = apkSteps.findIndex((step) => step.includes("scripts/verify-release-apk.sh"));
    const published = apkSteps.findIndex((step) => step.includes("upload-apk client"));

    expect(published).toBeGreaterThan(verify);
  });

  it("publishes the GitHub Release only after the landing site has the APK", () => {
    // The update prompt reads GitHub and downloads from the landing site. A
    // release published first offered build N while the site served N-1.
    const githubRelease = apkSteps.findIndex((step) => step.includes("gh release create"));
    const published = apkSteps.findIndex((step) => step.includes("upload-apk client"));
    const upload = apkSteps.findIndex((step) => step.includes("upload-artifact"));

    expect(published).toBeGreaterThanOrEqual(0);
    expect(githubRelease).toBeGreaterThan(published);
    expect(upload).toBeGreaterThan(githubRelease);
  });

  it("marks a release latest only from the run that replaced the landing file", () => {
    const release = apkSteps.find((step) => step.includes("gh release create"));
    // The step waits on the upload through the implicit success() of a bare
    // `if:`; a status function here would let it run after a failed upload.
    expect(release).not.toMatch(/always\(\)|failure\(\)|!cancelled\(\)/);
    expect(release).toMatch(
      /LATEST:\s*\$\{\{\s*github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'\s*\}\}/,
    );
    expect(release).toContain('latest="--latest=false"');
    expect(release).toContain('"$latest"');
  });

  it("writes the pending What's new notes into the release the app reads", () => {
    const release = apkSteps.find((step) => step.includes("gh release create"));
    expect(release).toContain("node scripts/whats-new.js notes");
    expect(release).toContain('--notes "$notes"');
  });

  it("files those notes under the version only after the latest release is out", () => {
    const record = apkSteps.findIndex((step) => step.includes("scripts/whats-new.js record"));
    const githubRelease = apkSteps.findIndex((step) => step.includes("gh release create"));
    expect(record).toBeGreaterThan(githubRelease);
    const step = apkSteps[record];
    // A manual dispatch publishes a not-latest release; its notes stay pending.
    expect(step).toMatch(/if:\s*github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
    expect(step).not.toMatch(/always\(\)|failure\(\)|!cancelled\(\)/);
    expect(step).toContain("git push origin HEAD:main");
  });

  it("does not fail the job when Actions artifact storage is full", () => {
    const upload = apkSteps.find((step) => step.includes("upload-artifact"));
    expect(upload).toMatch(/continue-on-error:\s*true/);
  });
});

describe("the release APK is built with Firebase, or not at all", () => {
  const stage = apkSteps.find((step) => step.includes("GOOGLE_SERVICES_JSON_BASE64"));

  it("stages the captain's config from a secret, never from the repository", () => {
    // The file is gitignored on purpose. If this step ever disappears,
    // app.config.ts finds nothing, omits `googleServicesFile`, and the build
    // stays green while the APK can never receive a notification.
    expect(stage).toBeDefined();
    expect(stage).toMatch(/GOOGLE_SERVICES_JSON_BASE64:\s*\$\{\{\s*secrets\.GOOGLE_SERVICES_JSON_BASE64\s*\}\}/);
  });

  it("fails loudly when the secret is missing instead of shipping without push", () => {
    expect(stage).toContain("::error::");
    expect(stage).toMatch(/exit 1/);
  });

  it("checks the file is this app's before spending twenty minutes on a build", () => {
    // One google-services.json covers all three GRIDGO apps; a file without an
    // entry for this package prebuilds happily and receives nothing.
    expect(stage).toContain("ph.gridgo.client");
  });

  it("writes it outside the workspace and hands the path to the config", () => {
    expect(stage).toContain('"$RUNNER_TEMP/google-services.json"');
    expect(stage).toMatch(/GOOGLE_SERVICES_JSON=\$RUNNER_TEMP\/google-services\.json/);
  });

  it("stages it before prebuild reads the config", () => {
    const staged = apkSteps.findIndex((step) => step.includes("GOOGLE_SERVICES_JSON_BASE64"));
    const prebuild = apkSteps.findIndex((step) => step.includes("expo prebuild"));
    expect(staged).toBeGreaterThanOrEqual(0);
    expect(prebuild).toBeGreaterThan(staged);
  });

  it("deletes it however the job ends", () => {
    const cleanup = apkSteps.find((step) => step.includes("rm -f") && step.includes("release.jks"));
    expect(cleanup).toContain("google-services.json");
  });
});

describe("the release Gradle JVM is provisioned for a Hermes assemble", () => {
  it("raises the signed-release job timeout past a slow runner's finish line", () => {
    expect(apk).toMatch(/timeout-minutes:\s*90/);
  });

  it("overwrites Expo's 2g daemon heap after prebuild and before Gradle", () => {
    const prebuild = apkSteps.findIndex((step) => step.includes("expo prebuild"));
    const heap = apkSteps.findIndex((step) => step.includes("org.gradle.jvmargs"));
    const build = apkSteps.findIndex((step) => step.includes("gradlew assembleRelease"));

    expect(prebuild).toBeGreaterThanOrEqual(0);
    expect(heap).toBeGreaterThan(prebuild);
    expect(build).toBeGreaterThan(heap);

    const heapStep = apkSteps[heap];
    expect(heapStep).toContain(
      "org.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8",
    );
    expect(heapStep).toContain("grep '^org.gradle.jvmargs=' gradle.properties");
  });

  it("caps Gradle workers so four do not each claim the heap", () => {
    const build = apkSteps.find((step) => step.includes("gradlew assembleRelease"));
    expect(build).toContain("./gradlew assembleRelease --no-daemon --max-workers=2");
  });
});

describe("a pull request never produces a signed release build", () => {
  it("fences the signing job off from the pull_request trigger", () => {
    expect(apk).toMatch(/if:\s*github\.event_name\s*!=\s*'pull_request'/);
  });

  it("keeps every secret inside that job", () => {
    const check = jobBody("check");
    expect(check).not.toMatch(/secrets\./);
  });

  it("checks the What's new notes on every pull request", () => {
    expect(jobBody("check")).toContain("node scripts/whats-new.js check");
  });

  it("force-exits Jest so an open handle cannot cancel the check job", () => {
    const check = jobBody("check");
    expect(check).toMatch(/npm test -- --ci --forceExit/);
  });

  it("does not run on GitHub with the laptop's Jest limits", () => {
    const check = jobBody("check");
    expect(check).toMatch(/npm test -- .*--maxWorkers=3 --workerIdleMemoryLimit=100%/);
  });
});


describe("the Play release notice waits for store availability", () => {
  it("persists pending metadata before upload and never announces immediately", () => {
    const queue = apkSteps.find((step) => step.includes("id: queue_play")) as string;
    expect(queue).toContain("github.ref == 'refs/heads/main'");
    expect(queue).toContain("github.event.inputs.play_bundle == 'true'");
    expect(queue).toContain("github.event.inputs.submit_to_play == 'true'");
    expect(queue).toContain("steps.play-track.outputs.track == 'alpha'");
    expect(queue).toContain("PLAY_TRACK: ${{ steps.play-track.outputs.track }}");
    expect(queue).toContain("node scripts/queue-store-release.mjs");
    expect(queue).toContain("RELEASE_BUILD_NUMBER: ${{ steps.config.outputs.code }}");
    expect(queue).not.toContain("RELEASE_ANNOUNCE_TOKEN");
    expect(apkSteps.indexOf(queue)).toBeLessThan(apkSteps.findIndex((s) => s.includes("PLAY_BUNDLE_PATH=")));
    const saved = apkSteps.find((step) => step.includes("name: pending-store-release-play")) as string;
    expect(saved).toContain("steps.queue_play.outcome == 'success'");
    expect(saved).toContain("retention-days: 7");
    expect(queue).not.toContain("continue-on-error");
    expect(saved).not.toContain("continue-on-error");
    const upload = apkSteps.find((s) => s.includes("PLAY_BUNDLE_PATH=")) as string;
    expect(apkSteps.indexOf(saved)).toBeLessThan(apkSteps.indexOf(upload));
    expect(upload).toContain("steps.save_play_notice.outcome == 'success'");
    expect(workflow).not.toContain("Broadcast the Play release");
  });

  it("leaves the APK announcement on its default channel", () => {
    const apk = apkSteps.find((step) => step.includes("scripts/announce-release.mjs")) as string;
    expect(apk).not.toContain("RELEASE_CHANNEL");
  });
});

describe("release push follows both successful publishes", () => {
  it("announces the released version only on a push to main", () => {
    const index = apkSteps.findIndex(step => step.includes("scripts/announce-release.mjs"));
    expect(index).toBeGreaterThan(apkSteps.findIndex(step => step.includes("gh release create")));
    const step = apkSteps[index];
    expect(step).toMatch(/if: github.event_name == 'push' && github.ref == 'refs\/heads\/main'/);
    expect(step).not.toMatch(/always\(\)|failure\(\)|!cancelled\(\)/);
    expect(step).toContain("continue-on-error: true");
    expect(step).toContain("secrets.RELEASE_ANNOUNCE_TOKEN");
    expect(step).toContain("steps.config.outputs.version");
    expect(step).toContain("RELEASE_APP: client");
  });
});

describe("a manual play_bundle run builds a Google Play bundle and publishes nothing", () => {
  const isPlay = /if:\s*github\.event\.inputs\.play_bundle == 'true'/;
  const notPlay = /if:\s*github\.event\.inputs\.play_bundle != 'true'/;
  const pushToMain = /if:\s*github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/;
  const bundleStep = () => apkSteps.find((step) => step.includes("gradlew bundleRelease"));
  const aabVerify = () =>
    apkSteps.find((step) => step.includes("scripts/verify-release-apk.sh") && step.includes(".aab"));
  const aabUpload = () =>
    apkSteps.find((step) => step.includes("upload-artifact") && step.includes("*.aab"));

  it("is a manual dispatch input that defaults off", () => {
    expect(workflow).toMatch(/ {6}play_bundle:\n[\s\S]*?type: boolean\n\s+default: false/);
  });

  it("builds the AAB with the APK's public configuration and the Play distribution flag", () => {
    const build = bundleStep();
    expect(build).toBeDefined();
    expect(build).toMatch(isPlay);
    expect(hasReleasePublicEnv(build as string)).toBe(true);
    expect(stepEnv(build as string)).toMatch(/EXPO_PUBLIC_APP_DISTRIBUTION:\s*play$/m);
    expect(build).toContain("pk_live_*");
    expect(build).toContain("./gradlew bundleRelease --no-daemon --max-workers=2");
  });

  it("sets the Play flag on that step alone, so the APK keeps its update prompt", () => {
    const flagged = apkSteps.filter((step) => step.includes("EXPO_PUBLIC_APP_DISTRIBUTION"));
    expect(flagged).toEqual([bundleStep()]);
    expect(workflow.split("\njobs:")[0]).not.toContain("EXPO_PUBLIC_APP_DISTRIBUTION");
    expect(apk.split(/\n {4}steps:/)[0]).not.toContain("EXPO_PUBLIC_APP_DISTRIBUTION");
  });

  it("skips every APK build step on a Play run and nothing else of the APK path changes", () => {
    for (const marker of [
      "gradlew assembleRelease",
      "apk/release/app-release.apk",
      'cp android/app/build/outputs/apk/release/app-release.apk',
    ]) {
      const step = apkSteps.find((s) => s.includes(marker));
      expect(step).toMatch(notPlay);
    }
    const apkUpload = apkSteps.find((step) => step.includes("upload-artifact") && step.includes("*.apk"));
    expect(apkUpload).toMatch(notPlay);
    expect(apkUpload).toMatch(/continue-on-error:\s*true/);
  });

  it("verifies the AAB's signer and bundle before uploading it", () => {
    const verify = aabVerify();
    expect(verify).toMatch(isPlay);
    expect(hasReleasePublicEnv(verify as string)).toBe(true);
    expect(verify).toContain("android/app/build/outputs/bundle/release/app-release.aab");
    expect(verify).toMatch(/ANDROID_KEY_ALIAS:\s*\$\{\{\s*secrets\.ANDROID_KEY_ALIAS\s*\}\}/);

    const build = apkSteps.indexOf(bundleStep() as string);
    const verified = apkSteps.indexOf(verify as string);
    const upload = apkSteps.indexOf(aabUpload() as string);
    expect(verified).toBeGreaterThan(build);
    expect(upload).toBeGreaterThan(verified);
  });

  it("uploads the AAB as an Actions artifact, and a failed upload fails the run", () => {
    const upload = aabUpload();
    expect(upload).toMatch(isPlay);
    expect(upload).not.toMatch(/continue-on-error/);
    expect(upload).toContain("if-no-files-found: error");
  });

  it("never reaches the landing site, a GitHub Release, the release push or What's new", () => {
    // A push event carries no inputs, so these push-only steps cannot run on a dispatch.
    for (const marker of ["upload-apk client", "scripts/announce-release.mjs", "scripts/whats-new.js record"]) {
      expect(apkSteps.find((step) => step.includes(marker))).toMatch(pushToMain);
    }
    const release = apkSteps.find((step) => step.includes("gh release create"));
    expect(release).toMatch(/&& github\.event\.inputs\.play_bundle != 'true'/);
  });

  it("serializes all Play edits with the checker without cancelling an APK build", () => {
    expect(workflow).toContain("github.event.inputs.play_bundle == 'true' && 'play-store-access' || format('android-apk-{0}', github.ref)");
    expect(workflow).toContain("cancel-in-progress: ${{ github.event.inputs.play_bundle != 'true' }}");
  });

  it("keeps the signing key cleanup for the Play run too", () => {
    const cleanup = apkSteps.find((step) => step.includes("rm -f") && step.includes("release.jks"));
    expect(cleanup).toMatch(/if:\s*always\(\)/);
  });
});

describe("submit_to_play uploads the verified AAB to the selected testing track only", () => {
  const eas = JSON.parse(readFileSync(join(__dirname, "..", "eas.json"), "utf8"));
  const submitStep = () => apkSteps.find((step) => step.includes("PLAY_BUNDLE_PATH="));
  const selectStep = apkSteps.find((step) => step.includes("id: play-track")) as string;

  // Exercise the actual shell allowlist without calling Google or touching credentials.
  function selectTrack(requested: string): Record<string, string> {
    const directory = mkdtempSync(join(tmpdir(), "gridgo-play-track-"));
    const output = join(directory, "outputs");
    const script = selectStep.split("run: |\n")[1].replace(/^ {10}/gm, "");
    try {
      execFileSync("bash", ["-c", script], {
        env: { ...process.env, REQUESTED_TRACK: requested, GITHUB_OUTPUT: output },
        stdio: "pipe",
      });
      return Object.fromEntries(
        readFileSync(output, "utf8").trim().split("\n").map((line) => line.split("=")),
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  it("offers only internal and closed, defaulting to closed", () => {
    expect(workflow).toMatch(
      / {6}play_track:\n[\s\S]*?type: choice\n\s+default: closed\n\s+options:\n\s+- internal\n\s+- closed\n\n/,
    );
    expect(selectTrack("")).toEqual(selectTrack("closed"));
    expect(selectTrack("internal")).toEqual({ track: "internal", label: "internal testing" });
    expect(selectTrack("closed")).toEqual({ track: "alpha", label: "closed testing" });
    for (const requested of ["", "internal", "closed"]) {
      expect(selectTrack(requested).track).not.toBe("production");
    }
  });

  it.each(["production", "alpha", "beta", "invalid", "closed; echo production"])(
    "rejects unsupported track input %s before submitting",
    (requested) => expect(() => selectTrack(requested)).toThrow(),
  );

  it("is a manual dispatch input that defaults off", () => {
    expect(workflow).toMatch(/ {6}submit_to_play:\n[\s\S]*?type: boolean\n\s+default: false/);
  });

  it("runs only on a Play bundle run that asked for it", () => {
    expect(submitStep()).toMatch(
      /if: github\.event\.inputs\.play_bundle == 'true' && github\.event\.inputs\.submit_to_play == 'true' && /,
    );
    expect(selectStep).toMatch(
      /if: github\.event\.inputs\.play_bundle == 'true' && github\.event\.inputs\.submit_to_play == 'true'\n/,
    );
    expect(selectStep).toContain("REQUESTED_TRACK: ${{ github.event.inputs.play_track }}");
    expect(apkSteps.filter((step) => /inputs\.play_track/.test(step))).toEqual([selectStep]);
    // The APK path cannot change.
    const readers = apkSteps.filter((step) => /inputs\.submit_to_play/.test(step));
    const named = apkSteps.find((step) => step.includes("Name the Play bundle"));
    const pending = apkSteps.find((step) => step.includes("RELEASE_CHANNEL: play"));
    expect(readers).toEqual([selectStep, named, pending, submitStep()]);
  });

  it("submits the AAB after it is verified and kept as an artifact", () => {
    const verified = apkSteps.findIndex(
      (step) => step.includes("scripts/verify-release-apk.sh") && step.includes(".aab"),
    );
    const kept = apkSteps.findIndex((step) => step.includes("upload-artifact") && step.includes("*.aab"));
    const submitted = apkSteps.indexOf(submitStep() as string);
    expect(submitted).toBeGreaterThan(verified);
    expect(submitted).toBeGreaterThan(kept);
  });

  it("uploads that AAB straight to Google Play, never through EAS Submit", () => {
    // Expo's free submit queue held bundles up to an hour; past the job
    // timeout, a release reached Play without its notes.
    const step = submitStep() as string;
    expect(step).toContain('PLAY_BUNDLE_PATH="$RUNNER_TEMP/play/$AAB"');
    expect(step).toContain("node scripts/play-release-notes.mjs");
    expect(step).not.toMatch(/eas-cli|eas submit|EXPO_TOKEN|SUBMIT_PROFILE/);
    expect(apkSteps.some((s) => /eas-cli|EXPO_TOKEN/.test(s))).toBe(false);
  });

  it("keeps the service-account key outside the workspace, private, and never echoed", () => {
    const step = submitStep() as string;
    expect(step).toMatch(
      /GOOGLE_PLAY_SERVICE_ACCOUNT_JSON:\s*\$\{\{\s*secrets\.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON\s*\}\}/,
    );
    expect(step).toContain('key="$RUNNER_TEMP/play-service-account.json"');
    expect(step).toContain("umask 077");
    expect(step).toContain('chmod 600 "$key"');
    expect(step).toContain(`trap 'rm -f "$key"' EXIT`);
    // The one expansion of the secret writes it to the key file.
    const expansions = step.split("\n").filter((line) => line.includes("$GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"));
    expect(expansions.map((line) => line.trim())).toEqual([
      `printf '%s' "$GOOGLE_PLAY_SERVICE_ACCOUNT_JSON" > "$key"`,
    ]);
    expect(step).not.toMatch(/--verbose|set -x/);

    const cleanup = apkSteps.find((step) => step.includes("rm -f") && step.includes("release.jks"));
    expect(cleanup).toContain("play-service-account.json");
  });

  it("sets the version's What's new on that release in the same upload", () => {
    const step = submitStep() as string;
    expect(step.match(/node scripts\/play-release-notes\.mjs/g)).toHaveLength(1);
    expect(step).toContain('PLAY_SERVICE_ACCOUNT_KEY_PATH="$key"');
    expect(step).toContain('PLAY_VERSION_CODE="$CODE"');
    expect(step).toContain('PLAY_VERSION="$VERSION"');
    expect(step).toContain('PLAY_PACKAGE="$PACKAGE"');
    expect(step).toContain("PLAY_TRACK: ${{ steps.play-track.outputs.track }}");
    expect(jobBody("check")).toContain("node --test scripts/play-release-notes.test.mjs");
  });

  it("uses the selected testing track in the step name and summaries", () => {
    const step = submitStep() as string;
    const named = apkSteps.find((s) => s.includes("Name the Play bundle"));
    expect(step).toContain("Upload the Play bundle to ${{ steps.play-track.outputs.label }}");
    for (const summary of [step, named]) {
      expect(summary).toContain("TRACK_LABEL: ${{ steps.play-track.outputs.label }}");
      expect(summary).toContain("$TRACK_LABEL");
      expect(summary).not.toContain("to the internal testing track");
    }
    expect(step).toContain('if [ "$PLAY_TRACK" = "alpha" ]');
    expect(step).toContain("Google reviews closed releases");
  });

  it("never builds Android on EAS", () => {
    // Android builds stay in this workflow with the upload key.
    expect(eas.build?.production?.android).toBeUndefined();
  });

  it("keeps this app linked to its EAS project for the iOS build", () => {
    const appJson = JSON.parse(readFileSync(join(__dirname, "..", "app.json"), "utf8"));
    expect(appJson.expo.owner).toBe("felyciaaa");
    expect(appJson.expo.extra.eas.projectId).toBe("2c012369-5b00-4454-bf1d-0bbf0d0917d8");
  });
});
