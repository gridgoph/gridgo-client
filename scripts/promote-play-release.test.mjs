import assert from 'node:assert/strict';
import test from 'node:test';
import { runPromotion } from './promote-play-release.mjs';

const dispatch = {
  GITHUB_REF: 'refs/heads/main',
  VERSION_CODE: '302',
  CONFIRM: 'RELEASE 302 TO PRODUCTION',
};
const releaseNotes = [
  { language: 'en-US', text: 'Improved order tracking.' },
  { language: 'fil', text: 'Pinahusay ang pagsubaybay sa order.' },
];
const edit = '/edits/test-edit';
const production = `${edit}/tracks/production`;
const reviewBehavior = `${edit}:commit?changesInReviewBehavior=`;

function mockPlay({ closedCode = '302', bundleCode = 302, releases = [], lifecycle = [], failAt, failureStatus = 400 } = {}) {
  const calls = [];
  const replies = new Map([
    ['POST /edits', { id: 'test-edit' }],
    [`GET ${edit}/tracks/alpha`, { releases: [{ versionCodes: [closedCode, '298'], releaseNotes }] }],
    [`GET ${edit}/bundles`, { bundles: [{ versionCode: bundleCode }] }],
    [`GET ${production}`, { releases }],
    ['GET /tracks/production/releases', { releases: lifecycle }],
    [`PUT ${production}`, {}],
    [`POST ${edit}:validate`, {}],
    [`POST ${reviewBehavior}ERROR_IF_IN_REVIEW`, {}],
    [`POST ${reviewBehavior}CANCEL_IN_REVIEW_AND_SUBMIT`, {}],
    [`DELETE ${edit}`, {}],
  ]);
  let summary;
  let update;
  const play = async (method, path, body) => {
    const call = `${method} ${path}`;
    calls.push(call);
    assert.ok(replies.has(call), `Unexpected Play call ${call}`);
    if (call === failAt) throw Object.assign(new Error('Play rejected the edit'), { status: failureStatus });
    if (call === `PUT ${production}`) update = body;
    return replies.get(call);
  };
  return {
    calls,
    get summary() { return summary; },
    get update() { return update; },
    run: (inputs = {}) => runPromotion({ ...dispatch, ...inputs }, async () => play, (value) => { summary = value; }),
  };
}

test('rejects invalid inputs and any non-exact confirm before connecting to Play', async () => {
  let connections = 0;
  const connect = async () => { connections++; };
  const cases = [
    [{ GITHUB_REF: 'refs/heads/dev' }, /main/],
    [{ VERSION_CODE: '' }, /version_code/],
    [{ VERSION_CODE: '0302' }, /version_code/],
    [{ VERSION_CODE: '302.0' }, /version_code/],
    [{ VERSION_CODE: '2100000001' }, /version_code/],
    [{ ROLLOUT: '0.009' }, /rollout/],
    [{ ROLLOUT: '1.01' }, /rollout/],
    [{ ROLLOUT: '0x1' }, /rollout/],
    [{ DRY_RUN: 'False' }, /dry_run/],
    [{ REPLACE_IN_REVIEW: 'yes' }, /replace_in_review/],
    [{ CONFIRM: 'release 302 to production' }, /confirm/],
    [{ CONFIRM: 'RELEASE 302 TO PRODUCTION ' }, /confirm/],
    [{ CONFIRM: 'RELEASE 303 TO PRODUCTION', REPLACE_IN_REVIEW: 'true' }, /confirm/],
  ];
  for (const [inputs, expected] of cases) {
    await assert.rejects(runPromotion({ ...dispatch, ...inputs }, connect, () => {}), expected);
  }
  assert.equal(connections, 0);
});

test('defaults to a full dry run, validates the proposed edit and discards it', async () => {
  const play = mockPlay();
  await play.run();
  assert.deepEqual(play.calls, [
    'POST /edits',
    `GET ${edit}/tracks/alpha`,
    `GET ${edit}/bundles`,
    `GET ${production}`,
    'GET /tracks/production/releases',
    `PUT ${production}`,
    `POST ${edit}:validate`,
    `DELETE ${edit}`,
  ]);
  assert.deepEqual(play.update, {
    track: 'production',
    releases: [{ versionCodes: ['302'], releaseNotes, status: 'completed' }],
  });
  assert.match(play.summary, /versionCode: 302/);
  assert.match(play.summary, /alpha.*production/);
  assert.match(play.summary, /Rollout: 100% \(full\)/);
  assert.match(play.summary, /en-US, fil/);
  assert.match(play.summary, /Dry run: Yes/);
  assert.match(play.summary, /Committed: No/);
});

test('requires both closed track membership and an existing AAB before updating production', async () => {
  for (const [options, expected] of [
    [{ closedCode: '301' }, /closed testing/],
    [{ bundleCode: 301 }, /App Bundle/],
  ]) {
    const play = mockPlay(options);
    await assert.rejects(play.run({ DRY_RUN: 'false' }), expected);
    assert.equal(play.calls.at(-1), `DELETE ${edit}`);
    assert.ok(!play.calls.includes(`PUT ${production}`));
    assert.match(play.summary, /Committed: No/);
  }
});

test('validates and commits a 1% rollout with an app-wide review guard', async () => {
  const play = mockPlay();
  await play.run({ DRY_RUN: 'false', ROLLOUT: '0.01' });
  assert.deepEqual(play.update.releases[0], {
    versionCodes: ['302'], releaseNotes, status: 'inProgress', userFraction: 0.01,
  });
  assert.deepEqual(play.calls.slice(-2), [`POST ${edit}:validate`, `POST ${reviewBehavior}ERROR_IF_IN_REVIEW`]);
  assert.match(play.summary, /Rollout: 1% \(staged\)/);
  assert.match(play.summary, /Committed: Yes/);
});

const activeRollout = { status: 'inProgress', versionCodes: ['300'], userFraction: 0.25 };
const inReview = {
  releaseLifecycleState: 'RELEASE_LIFECYCLE_STATE_IN_REVIEW',
  activeArtifacts: [{ versionCode: 301 }],
};

test('dry run reports production review and staged rollout without replacing them', async () => {
  const play = mockPlay({ releases: [activeRollout], lifecycle: [inReview] });
  await play.run();
  assert.match(play.summary, /In review.*301/);
  assert.match(play.summary, /In progress.*300.*25%/);
  assert.match(play.summary, /replace_in_review/);
  assert.match(play.summary, /Committed: No/);
  assert.ok(!play.calls.includes(`PUT ${production}`));
  assert.equal(play.calls.at(-1), `DELETE ${edit}`);
});

test('an in-progress or in-review production release independently requires explicit replacement', async () => {
  for (const options of [{ releases: [activeRollout] }, { lifecycle: [inReview] }]) {
    const play = mockPlay(options);
    await assert.rejects(play.run({ DRY_RUN: 'false' }), /replace_in_review/);
    assert.ok(!play.calls.includes(`PUT ${production}`));
    assert.equal(play.calls.at(-1), `DELETE ${edit}`);
  }
});

test('allows explicitly replacing a production release in review', async () => {
  const play = mockPlay({ lifecycle: [inReview] });
  await play.run({ DRY_RUN: 'false', REPLACE_IN_REVIEW: 'true' });
  assert.equal(play.calls.at(-1), `POST ${reviewBehavior}CANCEL_IN_REVIEW_AND_SUBMIT`);
  assert.match(play.summary, /Committed: Yes/);
});

test('permission to replace a staged rollout does not cancel an unrelated review', async () => {
  const play = mockPlay({ releases: [activeRollout] });
  await play.run({ DRY_RUN: 'false', REPLACE_IN_REVIEW: 'true' });
  assert.equal(play.calls.at(-1), `POST ${reviewBehavior}ERROR_IF_IN_REVIEW`);
});

test('discards the sole edit after either validation or commit fails', async () => {
  for (const failAt of [`POST ${edit}:validate`, `POST ${reviewBehavior}ERROR_IF_IN_REVIEW`]) {
    const play = mockPlay({ failAt });
    await assert.rejects(play.run({ DRY_RUN: 'false' }), /Play rejected the edit/);
    assert.deepEqual(play.calls.slice(-2), [failAt, `DELETE ${edit}`]);
    assert.match(play.summary, /Committed: No/);
  }
});

test('reports an unconfirmed commit on a server error and tries to discard the edit', async () => {
  const play = mockPlay({ failAt: `POST ${reviewBehavior}ERROR_IF_IN_REVIEW`, failureStatus: 503 });
  await assert.rejects(play.run({ DRY_RUN: 'false' }), /Play rejected the edit/);
  assert.equal(play.calls.at(-1), `DELETE ${edit}`);
  assert.match(play.summary, /Committed: Unconfirmed/);
  assert.match(play.summary, /Check Play Console before retrying/);
});
