import test from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {
  TARGETS,
  androidBuildChannel,
  fingerprintEntry,
  otaPlan,
  parseRuntimeTags,
  publishedProblems,
  platformEnv,
  publishTargets,
  readBuildRuntime,
  runtimeTag,
  setAndroidChannel,
  updateMessage,
} from './ota-update.mjs';

const OLD = 'a'.repeat(40);
const RELEASE = 'b'.repeat(40);
const R1 = '1'.repeat(40);
const R2 = '2'.repeat(40);
const RI = '3'.repeat(40);

const tags = (lines) => lines.map(([commit, tag]) => `${commit}\trefs/tags/${tag}`).join('\n');

test('only main builds follow production, and the Play bundle has its own channel', () => {
  assert.equal(androidBuildChannel({ ref: 'refs/heads/main', playBundle: false }), 'production');
  assert.equal(androidBuildChannel({ ref: 'refs/heads/main', playBundle: true }), 'production-play');
  assert.equal(androidBuildChannel({ ref: 'refs/heads/dev', playBundle: false }), 'preview');
  assert.equal(androidBuildChannel({ ref: 'refs/heads/dev', playBundle: true }), 'preview');
  assert.equal(androidBuildChannel({ ref: 'refs/pull/9/merge', playBundle: false }), 'preview');
});

test('the APK and Play exports cannot reuse each other’s Metro transforms', () => {
  const cacheVersion = (env) => execFileSync(process.execPath, ['-p', 'require("./metro.config.js").cacheVersion'], {
    cwd: new URL('../', import.meta.url),
    env,
    encoding: 'utf8',
  }).trim();
  const apk = { ...process.env };
  delete apk.EXPO_PUBLIC_APP_DISTRIBUTION;
  assert.notEqual(cacheVersion(apk), cacheVersion({ ...apk, EXPO_PUBLIC_APP_DISTRIBUTION: 'play' }));
});

test('a runtime tag is built only from a real channel, platform and fingerprint', () => {
  assert.equal(runtimeTag('production', 'android', R1), `ota-runtime/production/android/${R1}`);
  assert.throws(() => runtimeTag('production', 'web', R1));
  assert.throws(() => runtimeTag('../main', 'ios', R1));
  assert.throws(() => runtimeTag('production', 'ios', 'file:fingerprint'));
});

test('parseRuntimeTags reads ls-remote output and ignores anything else', () => {
  const out = [
    `${OLD}\trefs/tags/ota-runtime/production/android/${R1}`,
    `${OLD}\trefs/tags/v1.0.42`,
    `${OLD}\trefs/tags/ota-runtime/production/web/${R1}`,
    `${RELEASE}\trefs/tags/ota-runtime/production-play/android/${R2}`,
    '',
  ].join('\n');
  assert.deepEqual(parseRuntimeTags(out), [
    { commit: OLD, channel: 'production', platform: 'android', runtime: R1 },
    { commit: RELEASE, channel: 'production-play', platform: 'android', runtime: R2 },
  ]);
});

test('a JavaScript-only release publishes to every channel whose earlier build has the same runtime', () => {
  const recorded = parseRuntimeTags(tags([
    [OLD, `ota-runtime/production/android/${R1}`],
    [OLD, `ota-runtime/production/ios/${RI}`],
    [OLD, `ota-runtime/production-play/android/${R1}`],
  ]));
  const plan = otaPlan({ runtimes: { android: R1, ios: RI }, sha: RELEASE, recorded });
  assert.deepEqual(plan.map((d) => d.publish), [true, true, true]);
  assert.match(plan[0].reason, /^Publish: same native code as the Android APK \(side-load\) build from aaaaaaa/);
  assert.deepEqual(publishTargets(plan), [
    { channel: 'production', platform: 'android' },
    { channel: 'production', platform: 'ios' },
    { channel: 'production-play', platform: 'android' },
  ]);
});

test('a native change publishes nothing and says a full build is needed', () => {
  const recorded = parseRuntimeTags(tags([
    [OLD, `ota-runtime/production/android/${R1}`],
    [OLD, `ota-runtime/production/ios/${RI}`],
    [OLD, `ota-runtime/production-play/android/${R1}`],
    // The release's own APK ran first and recorded the new runtime.
    [RELEASE, `ota-runtime/production/android/${R2}`],
  ]));
  const plan = otaPlan({ runtimes: { android: R2, ios: '4'.repeat(40) }, sha: RELEASE, recorded });
  assert.deepEqual(plan.map((d) => d.publish), [false, false, false]);
  assert.match(plan[0].reason, /^Full build needed: native code changed in this release/);
  assert.match(plan[1].reason, /^Full build needed: no iPhone \(TestFlight\) build carries runtime 444444444444/);
  assert.match(plan[2].reason, /^Full build needed: no Android Play bundle build/);
  assert.deepEqual(publishTargets(plan), []);
});

test('a platform without a matching build is left out while the other still publishes', () => {
  const recorded = parseRuntimeTags(tags([[OLD, `ota-runtime/production/ios/${RI}`]]));
  const plan = otaPlan({ runtimes: { android: R1, ios: RI }, sha: RELEASE, recorded });
  assert.deepEqual(publishTargets(plan), [{ channel: 'production', platform: 'ios' }]);
});

test('a build on another channel never qualifies a release for this one', () => {
  const recorded = parseRuntimeTags(tags([[OLD, `ota-runtime/preview/android/${R1}`]]));
  const plan = otaPlan({ runtimes: { android: R1, ios: RI }, sha: RELEASE, recorded });
  assert.deepEqual(publishTargets(plan), []);
});

test('a missing runtime is an error, never a guess', () => {
  assert.throws(() => otaPlan({ runtimes: { android: R1 }, sha: RELEASE, recorded: [] }), /ios/);
  assert.equal(TARGETS.length, 3);
});

test('the update message carries version, commit and the What\'s new bullets only', () => {
  const notes = "## What's new\n\nRelease type: Fix\n\n- Photos load again.\n- Faster checkout.\n";
  assert.equal(
    updateMessage({ version: '1.0.750', sha: RELEASE, notes }),
    'GRIDGO Client 1.0.750 (bbbbbbb)\n- Photos load again.\n- Faster checkout.',
  );
  assert.equal(updateMessage({ version: '1.0.750', sha: RELEASE, notes: '' }), 'GRIDGO Client 1.0.750 (bbbbbbb)');
  const long = updateMessage({ version: '1', sha: RELEASE, notes: `- ${'x'.repeat(2000)}` });
  assert.equal(long.length, 1024);
});

test('the runtime is found in an APK, an AAB and an IPA', () => {
  assert.equal(fingerprintEntry(['AndroidManifest.xml', 'assets/fingerprint']), 'assets/fingerprint');
  assert.equal(fingerprintEntry(['base/manifest/AndroidManifest.xml', 'base/assets/fingerprint']), 'base/assets/fingerprint');
  assert.equal(
    fingerprintEntry(['Payload/GRIDGO.app/Info.plist', 'Payload/GRIDGO.app/EXUpdates.bundle/fingerprint']),
    'Payload/GRIDGO.app/EXUpdates.bundle/fingerprint',
  );
  assert.equal(fingerprintEntry(['assets/index.android.bundle']), null);
});

test('readBuildRuntime refuses a build without a readable fingerprint', () => {
  const fake = (entries, body) => (cmd, args) => (args[0] === '-Z1' ? entries.join('\n') : body);
  assert.equal(readBuildRuntime('app.apk', fake(['assets/fingerprint'], `${R1}\n`)), R1);
  assert.throws(() => readBuildRuntime('app.apk', fake(['assets/app.manifest'], '')), /no runtime fingerprint/);
  assert.throws(() => readBuildRuntime('app.apk', fake(['assets/fingerprint'], 'file:fingerprint')), /unreadable/);
});

test('setAndroidChannel adds the channel header once and replaces it on a second call', () => {
  const manifest = [
    '<manifest>',
    '  <application>',
    '    <meta-data android:name="expo.modules.updates.ENABLED" android:value="true"/>',
    '  </application>',
    '</manifest>',
  ].join('\n');
  const once = setAndroidChannel(manifest, 'production');
  assert.match(once, /UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY" android:value="\{&quot;expo-channel-name&quot;:&quot;production&quot;\}"\/>\n {2}<\/application>/);
  const twice = setAndroidChannel(once, 'production-play');
  assert.equal(twice.match(/REQUEST_HEADERS_KEY/g).length, 1);
  assert.match(twice, /production-play/);
  assert.throws(() => setAndroidChannel(manifest, 'Prod"uction'));
  assert.throws(() => setAndroidChannel('<manifest/>', 'production'), /no <application>/);
});

test('a publish that EAS put on another runtime is reported, never passed', () => {
  const expected = { android: R1, ios: RI };
  assert.deepEqual(publishedProblems([{ platform: 'android', runtimeVersion: R1 }, { platform: 'ios', runtimeVersion: RI }], expected), []);
  assert.match(publishedProblems([{ platform: 'ios', runtimeVersion: R2 }], expected)[0], /ios update went to runtime 2222/);
  assert.deepEqual(publishedProblems([], expected), ['EAS reported no published update.']);
});

test('each platform is computed without the other platform\'s Firebase file, like its store build', () => {
  const env = { GOOGLE_SERVICES_JSON: '/t/a.json', GOOGLE_SERVICE_INFO_PLIST: '/t/b.plist', PATH: '/bin' };
  assert.deepEqual(platformEnv('android', env), { GOOGLE_SERVICES_JSON: '/t/a.json', PATH: '/bin' });
  assert.deepEqual(platformEnv('ios', env), { GOOGLE_SERVICE_INFO_PLIST: '/t/b.plist', PATH: '/bin' });
  assert.equal(env.GOOGLE_SERVICE_INFO_PLIST, '/t/b.plist');
});
