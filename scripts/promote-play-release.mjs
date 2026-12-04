/** Promote a closed-testing AAB from GitHub Actions. No rebuild or upload. */
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connectPlay } from './play-release-notes.mjs';

const CLOSED_TESTING = 'alpha';
const PRODUCTION = 'production';
const CLIENT_PACKAGE = 'ph.gridgo.client';
const IN_REVIEW = 'RELEASE_LIFECYCLE_STATE_IN_REVIEW';
const REPLACEMENT_REQUIRED = 'Production has a release in review or in progress. Set replace_in_review=true to proceed.';
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumSignificantDigits: 16 });

function booleanInput(value, name, fallback) {
  if (value === undefined) return fallback;
  if (value === 'true' || value === 'false') return value === 'true';
  throw new Error(`${name} must be true or false.`);
}

function promotionInputs(env) {
  if (env.GITHUB_REF !== 'refs/heads/main') throw new Error('Dispatch this workflow from main.');
  const versionCode = env.VERSION_CODE;
  if (!/^[1-9]\d{0,9}$/.test(versionCode ?? '') || Number(versionCode) > 2_100_000_000) {
    throw new Error('version_code must be a positive integer at most 2100000000.');
  }
  const rawRollout = env.ROLLOUT ?? '1.0';
  const rollout = Number(rawRollout);
  if (!/^\d*\.?\d+$/.test(rawRollout) || rollout < 0.01 || rollout > 1) {
    throw new Error('rollout must be a decimal fraction from 0.01 to 1.0.');
  }
  const dryRun = booleanInput(env.DRY_RUN, 'dry_run', true);
  const replaceInReview = booleanInput(env.REPLACE_IN_REVIEW, 'replace_in_review', false);
  return { versionCode, rollout, dryRun, replaceInReview };
}

function versionCodes(codes = []) {
  return codes.map(String);
}

function summaryMarkdown(inputs, result) {
  const { versionCode, rollout, dryRun, replaceInReview } = inputs;
  const { conflicts, releaseNotes, outcome, committed } = result;
  return [
    '### Google Play production promotion',
    '',
    `- versionCode: ${versionCode}`,
    `- Track: ${CLOSED_TESTING} (closed testing) → ${PRODUCTION}`,
    `- Rollout: ${percent.format(rollout)} (${rollout === 1 ? 'full' : 'staged'})`,
    `- Dry run: ${dryRun ? 'Yes' : 'No'}`,
    `- Replacement authorized: ${replaceInReview ? 'Yes' : 'No'}`,
    `- Committed: ${committed}`,
    `- Result: ${outcome}`,
    ...(releaseNotes ? [`- Closed release note languages: ${releaseNotes.map(({ language }) => language).join(', ') || 'None'}`] : []),
    ...(conflicts.length ? ['', 'Existing production releases:', '', ...conflicts.map((line) => `- ${line}`)] : []),
    '',
  ].join('\n');
}

export async function runPromotion(env, connect, report) {
  const inputs = promotionInputs(env);
  const { versionCode, rollout, dryRun, replaceInReview } = inputs;
  const result = { committed: 'No', outcome: 'Failed. See the step log.', conflicts: [] };
  let play;
  let editPath;
  let failure;
  let cleanupFailure;

  try {
    // GitHub expression comparisons ignore case. Confirm here before OAuth.
    if (env.CONFIRM !== `RELEASE ${versionCode} TO PRODUCTION`) {
      throw new Error(`confirm must be exactly RELEASE ${versionCode} TO PRODUCTION.`);
    }
    play = await connect();
    const { id } = await play('POST', '/edits');
    if (!id) throw new Error('Play returned no edit ID.');
    editPath = `/edits/${encodeURIComponent(id)}`;

    const closed = await play('GET', `${editPath}/tracks/${CLOSED_TESTING}`);
    const source = closed.releases?.find((release) => versionCodes(release.versionCodes).includes(versionCode));
    if (!source) throw new Error(`Version ${versionCode} is missing from closed testing (${CLOSED_TESTING}).`);
    const { bundles } = await play('GET', `${editPath}/bundles`);
    if (!bundles?.some((bundle) => String(bundle.versionCode) === versionCode)) {
      throw new Error(`Play has no Android App Bundle for version ${versionCode}.`);
    }
    result.releaseNotes = source.releaseNotes ?? [];

    const productionPath = `${editPath}/tracks/${PRODUCTION}`;
    const production = await play('GET', productionPath);
    const lifecycle = await play('GET', `/tracks/${PRODUCTION}/releases`);
    const inProgress = (production.releases ?? []).filter((release) => release.status === 'inProgress');
    const inReview = (lifecycle.releases ?? []).filter((release) => release.releaseLifecycleState === IN_REVIEW);
    result.conflicts = [
      ...inReview.map(({ activeArtifacts }) =>
        `In review (version codes ${activeArtifacts?.map(({ versionCode }) => versionCode).join(', ') || 'unavailable'})`),
      ...inProgress.map(({ versionCodes: codes, userFraction }) =>
        `In progress (version codes ${versionCodes(codes).join(', ') || 'unavailable'}, rollout ${percent.format(userFraction)})`),
    ];

    if (result.conflicts.length && !replaceInReview) {
      result.outcome = REPLACEMENT_REQUIRED;
      if (!dryRun) throw new Error(REPLACEMENT_REQUIRED);
    } else {
      await play('PUT', productionPath, {
        track: PRODUCTION,
        releases: [{
          versionCodes: [versionCode],
          releaseNotes: result.releaseNotes,
          ...(rollout === 1 ? { status: 'completed' } : { status: 'inProgress', userFraction: rollout }),
        }],
      });
      await play('POST', `${editPath}:validate`);
      if (dryRun) {
        result.outcome = 'Dry run validated the proposed production edit.';
      } else {
        // Play's default cancels app-wide reviews. Allow it only when the
        // operator opted in and the review check found a production release.
        const behavior = inReview.length ? 'CANCEL_IN_REVIEW_AND_SUBMIT' : 'ERROR_IF_IN_REVIEW';
        try {
          await play('POST', `${editPath}:commit?changesInReviewBehavior=${behavior}`);
        } catch (error) {
          if (!error.status || error.status >= 500) {
            result.committed = 'Unconfirmed';
            result.outcome = 'Play did not confirm the commit. Check Play Console before retrying.';
          }
          throw error;
        }
        result.committed = 'Yes';
        result.outcome = 'Production edit committed to Google Play.';
      }
    }
  } catch (error) {
    failure = error;
  }

  if (editPath && result.committed !== 'Yes') {
    try {
      await play('DELETE', editPath);
    } catch (error) {
      if (error.status !== 404) cleanupFailure = `Play did not confirm that the edit was discarded. ${error.message}`;
    }
  }
  if (cleanupFailure) result.outcome += ' Play did not confirm edit cleanup.';
  report(summaryMarkdown(inputs, result));
  if (failure || cleanupFailure) throw new Error([failure?.message, cleanupFailure].filter(Boolean).join('\n'));
}

async function connectFromRunner() {
  const secret = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!secret) throw new Error('Missing GOOGLE_PLAY_SERVICE_ACCOUNT_JSON.');
  let key;
  try {
    key = JSON.parse(secret);
  } catch {
    throw new Error('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON must contain valid JSON.');
  }
  if (!key?.client_email || !key?.private_key) throw new Error('The Play service account JSON is missing key fields.');
  // Keep the key in this process and pin the token exchange to Google's host.
  key.token_uri = 'https://oauth2.googleapis.com/token';
  return connectPlay({ key, packageName: CLIENT_PACKAGE }, (url, options) =>
    fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(60_000) }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runPromotion(process.env, connectFromRunner, (summary) => {
    const path = process.env.GITHUB_STEP_SUMMARY;
    if (path) appendFileSync(path, summary);
    else console.log(summary);
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
