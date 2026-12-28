import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { changedFiles, skippable } from './ci-scope.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const tracked = git(root, 'ls-files').split('\n');

test('app code, tests, notes and documents skip the update runtime check', () => {
  for (const file of [
    'app/_layout.tsx',
    'components/Button.tsx',
    'lib/api.ts',
    'store/__tests__/push.test.ts',
    'assets/illustrations/checkout-day.webp',
    'global.css',
    'whats-new/731-order-tabs.md',
    'WHATS_NEW.md',
    'docs/store/README.md',
  ]) {
    assert.deepEqual(skippable([file]), { runtime: true, tests: false }, file);
  }
});

test('everything native, and everything unknown, runs every check', () => {
  for (const file of [
    'package-lock.json',
    'package.json',
    'app.json',
    'app.config.ts',
    'plugins/withOkHttpKeepAlive.js',
    'modules/gridgo-picker/android/build.gradle',
    'modules/gridgo-play-update/README.md',
    'fingerprint.config.js',
    'react-native.config.js',
    'metro.config.js',
    'babel.config.js',
    'eas.json',
    '.gitignore',
    '.npmrc',
    'assets/images/icon.png',
    'assets/fonts/Satoshi-Regular.otf',
    'scripts/check-update-runtime.sh',
    'scripts/check-android-bundle.sh',
    'scripts/ci-scope.mjs',
    'scripts/ota-update.mjs',
    'scripts/whats-new.js',
    '.github/workflows/android-release.yml',
    'android/app/build.gradle',
    'brand-new-folder/file.ts',
    'nested/app/screen.tsx',
  ]) {
    assert.deepEqual(skippable([file]), { runtime: false, tests: false }, file);
    // One such file among many is enough.
    assert.deepEqual(skippable(['lib/api.ts', 'AGENTS.md', file]), { runtime: false, tests: false }, file);
  }
  assert.deepEqual(skippable([]), { runtime: false, tests: false });
});

test('only documentation that nothing reads skips the type check and Jest', () => {
  assert.deepEqual(skippable(['AGENTS.md', 'ENGINEERING.md', 'docs/SERVICE_ORDER.md']), { runtime: true, tests: true });
  for (const file of ['README.md', 'WHATS_NEW.md', 'NEW.md', 'docs/store/README.md', 'docs/icons/catalog.js', 'whats-new/1.md']) {
    assert.equal(skippable(['AGENTS.md', file]).tests, false, file);
  }
});

test('no test or script opens a document that skips the tests', () => {
  const code = tracked.filter((file) => /\.(test\.\w+|sh|py|cjs|mjs|js)$|^test\//.test(file) && !/^(docs|\.agents)\/|ci-scope/.test(file));
  for (const doc of tracked.filter((file) => skippable([file]).tests)) {
    // A README is named by its folder, since README.md alone is the root one.
    const name = doc.endsWith('/README.md') ? doc : doc.split('/').at(-1);
    const quoted = new RegExp(`["'\`][^"'\`\\n]*${name.replaceAll('.', '\\.')}["'\`]`);
    for (const file of code) assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), quoted, `${file} names ${doc}`);
  }
});

test('nothing the Android fingerprint hashes can skip the update runtime check', () => {
  const output = execFileSync('npx', ['expo-updates', 'fingerprint:generate', '--platform', 'android'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const sources = JSON.parse(output.slice(output.indexOf('{'))).sources.flatMap((source) => source.filePath ?? []);
  const own = sources.filter((path) => !path.startsWith('node_modules/'));
  for (const known of ['eas.json', 'assets/images/icon.png', 'plugins/withOkHttpKeepAlive.js', 'scripts/whats-new.js']) {
    assert.ok(own.includes(known), `the fingerprint no longer hashes ${known}`);
  }
  for (const path of own) {
    assert.equal(skippable([path]).runtime, false, path);
    assert.equal(skippable([`${path}/file`]).runtime, false, path);
    // Nor may it hash a folder that holds a path on the list.
    for (const file of tracked) if (file.startsWith(`${path}/`)) assert.equal(skippable([file]).runtime, false, file);
  }
});

test('a pull request is compared with its base as a whole, or not at all', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-scope-'));
  try {
    const origin = join(dir, 'origin');
    mkdirSync(join(origin, 'plugins'), { recursive: true });
    const commit = (message) => {
      git(origin, 'add', '-A');
      git(origin, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', message);
      return git(origin, 'rev-parse', 'HEAD');
    };
    git(origin, 'init', '-q', '-b', 'dev');
    git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    writeFileSync(join(origin, 'plugins', 'moved.js'), 'module.exports = 1;\n');
    commit('base');
    git(origin, 'checkout', '-qb', 'feature');
    mkdirSync(join(origin, 'lib'));
    git(origin, 'mv', 'plugins/moved.js', 'lib/moved.js');
    commit('an early commit moves a plugin');
    writeFileSync(join(origin, 'lib', 'last one.ts'), 'export {};\n');
    const headSha = commit('the last commit touches lib only');
    git(origin, 'checkout', '-q', 'dev');
    writeFileSync(join(origin, 'app.json'), '{}\n');
    commit('dev moves on; not part of the pull request');
    git(origin, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'merge', '-q', '--no-ff', '-m', 'merge', 'feature');
    const mergeSha = git(origin, 'rev-parse', 'HEAD');

    // As actions/checkout leaves it: one commit, no history.
    const cwd = join(dir, 'checkout');
    execFileSync('git', ['clone', '-q', '--depth=1', `file://${origin}`, cwd]);
    const files = changedFiles({ cwd, mergeSha, headSha });
    assert.deepEqual(files.sort(), ['lib/last one.ts', 'lib/moved.js', 'plugins/moved.js']);
    assert.equal(skippable(files).runtime, false);

    assert.throws(() => changedFiles({ cwd, mergeSha, headSha: mergeSha }), /not the merge/);
    // What the workflow step itself answers.
    const answer = (sha) => {
      const output = join(dir, `output-${sha}`);
      execFileSync('node', [join(root, 'scripts', 'ci-scope.mjs')], {
        cwd,
        env: { ...process.env, GITHUB_SHA: sha, HEAD_SHA: headSha, GITHUB_OUTPUT: output },
        stdio: 'ignore',
      });
      return readFileSync(output, 'utf8');
    };
    assert.equal(answer(mergeSha), 'skip_runtime=false\nskip_tests=false\n', 'a plugin moved');
    assert.equal(answer('f'.repeat(40)), 'skip_runtime=false\nskip_tests=false\n', 'the comparison failed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
