/**
 * Which of the slow checks in `Config and tests` a pull request into dev needs
 * (.github/workflows/android-release.yml). Anything else (main, a manual run,
 * a pull request into another branch) never runs this and checks everything.
 *
 * Two things can be left out, each only when every changed file is on its list.
 * A file on neither list, or any error here, runs everything.
 *
 * - The update runtime check (scripts/check-update-runtime.sh). It also bundles
 *   the JavaScript twice, so the workflow runs scripts/check-android-bundle.sh
 *   in its place.
 * - The type check and Jest, for documentation nothing reads.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Paths that cannot change an Android build's runtime or its generated native
 * project. scripts/ci-scope.test.mjs compares them with the files the
 * fingerprint hashes. whats-new/ and WHATS_NEW.md are read by app.config.ts,
 * but only into `extra`, which fingerprint.config.js leaves out.
 */
const NOT_NATIVE = [
  /^(app|components|constants|data|docs|hooks|lib|store|types)\//,
  /^(test|__tests__|play-gallery|whats-new)\//,
  /^assets\/illustrations\//,
  /^[^/]+\.md$/,
  /^(global\.css|jest\.setup\.js|jest\.resolver\.js)$/,
];

/**
 * Documentation no test or script opens. Not README.md or WHATS_NEW.md, which
 * tests read, nor docs/store/, which scripts/check-store.cjs packs.
 */
const UNREAD_DOCS = [/^(AGENTS|ENGINEERING|PRD|design-qa)\.md$/, /^docs\/(?!store\/).*\.md$/];

const all = (files, list) => files.length > 0 && files.every((file) => list.some((path) => path.test(file)));

/** @param files every path the pull request adds, changes or deletes. */
export function skippable(files) {
  return { runtime: all(files, NOT_NATIVE), tests: all(files, UNREAD_DOCS) };
}

/**
 * Every path the pull request changes. GitHub checks out the merge of the pull
 * request into its base, so its first parent is the base it is tested with.
 */
export function changedFiles({ cwd, mergeSha, headSha }) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  // The checkout holds one commit; its two parents are needed as well.
  git('fetch', '--quiet', '--no-tags', '--depth=2', 'origin', mergeSha);
  const [commit, ...parents] = git('rev-list', '--parents', '-n', '1', 'HEAD').trim().split(' ');
  if (commit !== mergeSha || parents.length !== 2 || parents[1] !== headSha) {
    throw new Error('the checkout is not the merge of this pull request into its base');
  }
  // Without renames, a moved file is listed under its old path and its new one.
  return git('diff', '--name-only', '--no-renames', '-z', parents[0], commit).split('\0').filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let skip = { runtime: false, tests: false };
  try {
    const files = changedFiles({ cwd: process.cwd(), mergeSha: process.env.GITHUB_SHA, headSha: process.env.HEAD_SHA });
    console.log(`This pull request changes ${files.length} file(s):\n${files.map((file) => `  ${file}`).join('\n')}`);
    skip = skippable(files);
  } catch (error) {
    console.log(`Could not compare this pull request with its base: ${error.message}`);
  }
  console.log(
    skip.runtime
      ? 'Update runtime check: skipped, no changed file can reach native code. The Android JavaScript is still bundled.'
      : 'Update runtime check: runs.',
  );
  console.log(
    skip.tests
      ? 'Type check and unit tests: skipped, only documentation that nothing reads has changed.'
      : 'Type check and unit tests: run.',
  );
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `skip_runtime=${skip.runtime}\nskip_tests=${skip.tests}\n`);
  }
}
