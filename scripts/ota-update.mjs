/**
 * Over-the-air updates (EAS Update): which channel a build listens on, which
 * runtime it carries, and whether a release may be published to it.
 *
 * A build's runtime version is the fingerprint of its native side
 * (`runtimeVersion: { policy: "fingerprint" }` in app.json, tuned by
 * fingerprint.config.js). EAS serves an update only to builds on its channel
 * with the same runtime version, so a JavaScript change never reaches a build
 * that lacks the native code it needs.
 *
 * Every store build records the runtime it shipped as a lightweight git tag,
 * `ota-runtime/<channel>/<platform>/<runtime>`, on the commit it was built
 * from, and only if no build on that channel and platform carried it before.
 * So the tag names the first build with that native side. The update workflow
 * (.github/workflows/ota-update.yml) publishes a release to a channel and
 * platform only when that tag exists and points at an earlier commit: a store
 * build made before this release is running the same native code. Otherwise
 * native code changed and the release needs a full build.
 *
 * The Play bundle listens on its own channel. It is bundled with
 * EXPO_PUBLIC_APP_DISTRIBUTION=play, which turns off the side-load update
 * prompt and download links (lib/buildDistribution.ts); the side-load bundle
 * reaching a Play install would put them back.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const TAG_PREFIX = 'ota-runtime';

/** Every channel and platform the workflow may publish to, in summary order. */
export const TARGETS = [
  { channel: 'production', platform: 'android', label: 'Android APK (side-load)' },
  { channel: 'production', platform: 'ios', label: 'iPhone (TestFlight)' },
  { channel: 'production-play', platform: 'android', label: 'Android Play bundle' },
];

/** EAS Update uses runtime fingerprints as sha1 hex. */
const RUNTIME = /^[0-9a-f]{40}$/;
const CHANNEL = /^[a-z][a-z0-9-]{0,39}$/;
const PLATFORM = /^(android|ios)$/;

/**
 * The channel an Android build listens on. Only builds from main follow
 * production, and the Play bundle has its own channel; a build dispatched
 * from any other branch listens on `preview`, where nothing is published.
 */
export function androidBuildChannel({ ref, playBundle }) {
  if (ref !== 'refs/heads/main') return 'preview';
  return playBundle ? 'production-play' : 'production';
}

export function runtimeTag(channel, platform, runtime) {
  if (!CHANNEL.test(channel)) throw new Error(`Not a channel: ${channel}`);
  if (!PLATFORM.test(platform)) throw new Error(`Not a platform: ${platform}`);
  if (!RUNTIME.test(runtime)) throw new Error(`Not a runtime fingerprint: ${runtime}`);
  return `${TAG_PREFIX}/${channel}/${platform}/${runtime}`;
}

/** Recorded builds from `git ls-remote --tags origin 'refs/tags/ota-runtime/*'`. */
export function parseRuntimeTags(lsRemote) {
  const builds = [];
  for (const line of lsRemote.split('\n')) {
    const match = /^([0-9a-f]{40})\s+refs\/tags\/ota-runtime\/([^/]+)\/([^/]+)\/([0-9a-f]{40})$/.exec(line.trim());
    if (!match) continue;
    const [, commit, channel, platform, runtime] = match;
    if (CHANNEL.test(channel) && PLATFORM.test(platform)) builds.push({ commit, channel, platform, runtime });
  }
  return builds;
}

/**
 * Whether one channel and platform takes this release.
 *
 * @param target `{ channel, platform, label }` from TARGETS.
 * @param runtime this release's runtime fingerprint for that platform.
 * @param sha the commit the release was built from.
 * @param recorded parsed runtime tags.
 */
export function otaDecision(target, runtime, sha, recorded) {
  const short = runtime.slice(0, 12);
  const build = recorded.find(
    (b) => b.channel === target.channel && b.platform === target.platform && b.runtime === runtime,
  );
  if (!build) {
    return {
      ...target,
      runtime,
      publish: false,
      reason: `Full build needed: no ${target.label} build carries runtime ${short}. Native code changed since the last one.`,
    };
  }
  if (build.commit === sha) {
    return {
      ...target,
      runtime,
      publish: false,
      reason: `Full build needed: native code changed in this release. The ${target.label} build from this commit is the first with runtime ${short}; older installs need it.`,
    };
  }
  return {
    ...target,
    runtime,
    publish: true,
    reason: `Publish: same native code as the ${target.label} build from ${build.commit.slice(0, 7)} (runtime ${short}).`,
  };
}

/** Decisions for every target, given this release's runtime per platform. */
export function otaPlan({ runtimes, sha, recorded, targets = TARGETS }) {
  return targets.map((target) => {
    const runtime = runtimes[target.platform];
    if (!RUNTIME.test(runtime ?? '')) throw new Error(`No runtime fingerprint for ${target.platform}`);
    return otaDecision(target, runtime, sha, recorded);
  });
}

/** The channel and platform pairs to publish, one `eas update` each. */
export function publishTargets(plan) {
  return plan.filter((d) => d.publish).map(({ channel, platform }) => ({ channel, platform }));
}

/**
 * The environment a platform's runtime is computed in: the shape of that
 * platform's store build. The APK job stages only the Android Firebase file
 * and the iPhone job only the iOS one, and the iOS file loads Firebase's iOS
 * config plugin, which is part of every fingerprint. So each platform is
 * computed, and published, without the other platform's file.
 */
export function platformEnv(platform, env = process.env) {
  const other = platform === 'android' ? 'GOOGLE_SERVICE_INFO_PLIST' : 'GOOGLE_SERVICES_JSON';
  const { [other]: _dropped, ...rest } = env;
  return rest;
}

/**
 * The update message EAS shows beside the update: version, commit and the
 * release's What's new bullets. EAS caps a message at 1,024 characters.
 */
export function updateMessage({ version, sha, notes }) {
  const bullets = notes
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '));
  const head = `GRIDGO Client ${version} (${sha.slice(0, 7)})`;
  const message = bullets.length ? `${head}\n${bullets.join('\n')}` : head;
  return message.length <= 1024 ? message : `${message.slice(0, 1021)}...`;
}

/**
 * What is wrong with an `eas update --json` result: EAS computes the runtime
 * again while it publishes, and an update on any other runtime than the one
 * the store builds carry reaches no phone.
 */
export function publishedProblems(updates, expected) {
  if (!Array.isArray(updates) || updates.length === 0) return ['EAS reported no published update.'];
  return updates
    .filter((u) => u.runtimeVersion !== expected[u.platform])
    .map((u) => `The ${u.platform} update went to runtime ${u.runtimeVersion}, not ${expected[u.platform]}: no store build will receive it. Check fingerprint.config.js.`);
}

/** The archive path that holds a build's runtime fingerprint, from `unzip -Z1`. */
export function fingerprintEntry(entries) {
  const pattern = /^(?:base\/)?assets\/fingerprint$|^Payload\/[^/]+\.app\/EXUpdates\.bundle\/fingerprint$/;
  return entries.find((entry) => pattern.test(entry)) ?? null;
}

/** The runtime an APK, AAB or IPA carries, read from the archive itself. */
export function readBuildRuntime(archive, run = execFileSync) {
  const entries = run('unzip', ['-Z1', archive], { encoding: 'utf8' }).split('\n');
  const entry = fingerprintEntry(entries);
  if (!entry) throw new Error(`${archive} carries no runtime fingerprint (is expo-updates in the build?)`);
  const runtime = run('unzip', ['-p', archive, entry], { encoding: 'utf8' }).trim();
  if (!RUNTIME.test(runtime)) throw new Error(`${archive} has an unreadable runtime fingerprint`);
  return runtime;
}

/** Point a prebuilt Android project at a channel, as `eas build` does. */
export function setAndroidChannel(manifest, channel) {
  if (!CHANNEL.test(channel)) throw new Error(`Not a channel: ${channel}`);
  const name = 'expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY';
  const value = JSON.stringify({ 'expo-channel-name': channel }).replace(/"/g, '&quot;');
  const item = `<meta-data android:name="${name}" android:value="${value}"/>`;
  const existing = new RegExp(`<meta-data android:name="${name.replace(/\./g, '\\.')}"[^>]*/>`);
  if (existing.test(manifest)) return manifest.replace(existing, item);
  const close = /^([ \t]*)<\/application>/m;
  if (!close.test(manifest)) throw new Error('AndroidManifest.xml has no <application>');
  return manifest.replace(close, (_, indent) => `${indent}${item}\n${indent}</application>`);
}

function runtimeFor(platform) {
  const out = execFileSync('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], {
    encoding: 'utf8',
    env: platformEnv(platform),
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return JSON.parse(out).runtimeVersion;
}

function output(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function summary(lines) {
  const text = `${lines.join('\n')}\n`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  else process.stdout.write(text);
}

const commands = {
  /** channel <ref> <playBundle:true|false> — print the Android build channel. */
  channel([ref, playBundle]) {
    console.log(androidBuildChannel({ ref, playBundle: playBundle === 'true' }));
  },

  /** set-android-channel <AndroidManifest.xml> <channel> */
  'set-android-channel'([file, channel]) {
    writeFileSync(file, setAndroidChannel(readFileSync(file, 'utf8'), channel));
    console.log(`Update channel: ${channel}`);
  },

  /** runtime <platform> — this checkout's runtime fingerprint. */
  runtime([platform]) {
    console.log(runtimeFor(platform));
  },

  /** build-runtime <apk|aab|ipa> — the runtime a built archive carries. */
  'build-runtime'([archive]) {
    console.log(readBuildRuntime(archive));
  },

  /** tag <channel> <platform> <runtime> — the tag that records a build. */
  tag([channel, platform, runtime]) {
    console.log(runtimeTag(channel, platform, runtime));
  },

  /**
   * plan <sha> [ls-remote file] — decide every target for this checkout and
   * write the decisions as step outputs and a summary table. Runtimes may be
   * given as OTA_RUNTIME_ANDROID / OTA_RUNTIME_IOS, else they are computed.
   */
  plan([sha, tagsFile]) {
    const lsRemote = tagsFile
      ? readFileSync(tagsFile, 'utf8')
      : execFileSync('git', ['ls-remote', '--tags', 'origin', `refs/tags/${TAG_PREFIX}/*`], { encoding: 'utf8' });
    const runtimes = {
      android: process.env.OTA_RUNTIME_ANDROID || runtimeFor('android'),
      ios: process.env.OTA_RUNTIME_IOS || runtimeFor('ios'),
    };
    const plan = otaPlan({ runtimes, sha, recorded: parseRuntimeTags(lsRemote) });
    const targets = publishTargets(plan);
    output('targets', JSON.stringify(targets));
    output('publish', targets.length > 0 ? 'true' : 'false');
    output('runtime_android', runtimes.android);
    output('runtime_ios', runtimes.ios);
    summary([
      '| Channel | Platform | Runtime | Decision |',
      '|---|---|---|---|',
      ...plan.map((d) => `| \`${d.channel}\` | ${d.label} | \`${d.runtime.slice(0, 12)}\` | ${d.reason} |`),
      '',
      targets.length
        ? `Publishing to: ${targets.map((t) => `\`${t.channel}\` (${t.platform})`).join(', ')}.`
        : '**Nothing is published.** Native code changed since every store build, so this release needs a full build (APK, Play bundle or TestFlight) before it can reach phones.',
    ]);
  },

  /**
   * published <eas update --json output> <channel> — summarise what EAS
   * published and fail if it went to a runtime no store build carries.
   * Expects RUNTIME_ANDROID / RUNTIME_IOS from the plan.
   */
  published([file, channel]) {
    const updates = JSON.parse(readFileSync(file, 'utf8'));
    const expected = { android: process.env.RUNTIME_ANDROID, ios: process.env.RUNTIME_IOS };
    const problems = publishedProblems(updates, expected);
    summary([
      '',
      '| Published to | Platform | Runtime | Update group |',
      '|---|---|---|---|',
      ...updates.map((u) => `| \`${channel}\` | ${u.platform} | \`${u.runtimeVersion.slice(0, 12)}\` | \`${u.group}\` |`),
      '',
      'To roll back, see README.md "Releasing a fix over the air".',
    ]);
    if (problems.length) throw new Error(problems.join(' '));
  },

  /** message <version> <sha> — the update message, from the pending What's new notes. */
  message([version, sha]) {
    const notes = execFileSync('node', ['scripts/whats-new.js', 'notes'], { encoding: 'utf8' });
    console.log(updateMessage({ version, sha, notes }));
  },
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, ...args] = process.argv.slice(2);
  const command = commands[name];
  if (!command) {
    console.error(`Usage: node scripts/ota-update.mjs <${Object.keys(commands).join('|')}> ...`);
    process.exit(2);
  }
  try {
    command(args);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
