# Firstmate · GRIDGO Client beta handoff

You are the release owner for [gridgoph/gridgo-client PR #731](https://github.com/gridgoph/gridgo-client/pull/731). Coordinate with the maintainer so **one owner** runs each upload. Scope is the Android **closed** track and iPhone **TestFlight** for `ph.gridgo.client`, plus store artwork review. No public release, production promotion, site upload, OTA, backend deployment, broadcast or new tester invitations.

## 1. Agree the revision

- Fetch dev, main and the PR branch without overwriting local work. Verify origin, the supplied head SHA, PR review status, checks, the diff since handoff and any existing releases or jobs. Use the reviewed revision containing these changes for both builds. If an approved merge or squash already happened, verify its actual tree and record the resulting SHA.
- Work on the authorized release ref. Only merge or move a shared branch with explicit authorization. Never run signing workflows on untrusted changes. Recheck both YAML files at that SHA and confirm access, signing, identifiers, API compatibility and the intended tester groups. Do not print secrets.
- **Do not push main to sync.** Main pushes can publish a website APK and GitHub Release, send a notice, record release notes and trigger an OTA. A trusted, approved non-main ref can use the manual testing workflows. Its Android bundle listens on `preview`. A main Play build listens on `production-play`. iOS uses the `production` profile and channel. Confirm that choice and check the installed runtime for older compatible updates. If no approved ref is suitable, report that specific decision.

## 2. Preflight

- Run `npm ci` with the repo’s Node 24 toolchain. Run strict TypeScript, lint, `npm run icons:check`, `node scripts/whats-new.js check`, Jest and the workflow’s release tests. Read [release checks](release-checks.md). Verify the deployed API supports the client before distribution.
- Exercise a clean install and upgrade on both platforms. On an isolated API with synthetic profiles, check sign-in, Home, Quick actions, theme, search, Express and regular orders, sample artwork, quoted totals, receipt, tracking, chat and organization access. Test small screens and larger text. Pay special attention to the iOS keyboard and safe areas, Android’s file picker under memory pressure and the space above the plus button. Use only safe test fixtures. Never run test orders or payments against production.
- Check current store versions and active workflows. A duplicate, uncertain or partially completed upload must be reconciled with store history before a retry. If one platform succeeded, keep its build.

## 3. Distribute the approved builds

| Manual GitHub Actions workflow | Inputs and verification |
|---|---|
| Android release APK or Play testing bundle (`.github/workflows/android-release.yml`) | Fresh dispatch with `publish_release=false`, `play_bundle=true`, `submit_to_play=true`, `play_track=closed`. The workflow maps closed to `alpha`. Check the run-derived versionCode exceeds all used codes. Verify package, AAB signature, runtime, notes and exact track. Keep the shared `play-store-access` queue. Never substitute internal or production. |
| iOS TestFlight (`.github/workflows/ios-testflight.yml`) | Dispatch with `submit_to_testflight=true`. The Mac runner uses local EAS production signing and a remotely incremented build number. Record the IPA version, build, bundle ID, channel and runtime. Verify processing, export compliance, approved tester groups and any necessary beta review. Use [What to test](iphone/testflight.txt). No App Store production submission. |

Check both workflow run SHAs. Confirm the exact versions can be installed by the intended testers. Distinguish uploaded, processing, in review and available. Check [Play closed testing](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en) and [TestFlight](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/) for pending gates. A pending review is a status to report, never a reason to upload again.

For eligible main uploads, keep the existing pre-upload notice record and the availability checks in [STORE_RELEASE_NOTICES.md](https://github.com/gridgoph/gridgo-client/blob/feat/sticker-navigation/docs/STORE_RELEASE_NOTICES.md). A non-main upload does not queue one. Never compensate by broadcasting manually.

## 4. Review artwork separately

Use the [store kit](README.md). Match all six scenes with the build, use native captures when needed, check prices and permissions, and keep prior listing assets for rollback. Prepare the English iPhone set and one Android set plus the Play feature graphic. If available, use private drafts only. Check locale, unrelated pending edits and [managed publishing](https://support.google.com/googleplay/android-developer/answer/9859654?hl=en) before touching a listing. Keep public listings aligned to the version available to the public. Obtain separate approval before making store changes visible.

## 5. Return evidence

Report the synced SHA, review and checks, workflow links, versions, build numbers, channels, groups, track, exact install results, pending review steps, artwork comparison and listing status. Include any mismatch, recovery plan and the next owner. Share sanitized evidence only. Never mark a build available without checking.
