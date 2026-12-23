# GRIDGO Client · release checks, 22 December 2026

**Public submission is pending manual verification.** The PR prepares the product and English artwork. No signed store build, listing change, approval or public availability is implied. Use the [Firstmate handoff](FIRSTMATE.md) to coordinate beta releases.

## Evidence and manual gates

- The Android 16 Expo Go review covered at least one state on 79 routes. The isolated API returned matching amounts for a regular two-item order (₱727), Express (₱18) and a group job (₱36.25). It also rejected a duplicate proof and a member opening the host’s order. No funds moved. The user interface reached payment review with test files.
- At client revision `06cb7825` the Android and iOS Jest presets passed 8,456 and 8,464 tests. Metro exported both platforms. These checks cover JavaScript and bundling. Native iOS, signed store installs and real background delivery are still open.
- Two existing API expectations differ from local defaults. See `tests/refunds-postgres.test.js` for daily versus weekly netting and `tests/order-sharing-postgres.test.js` for first-delivery relief. Explicit-mode tests passed. Confirm intended deployed settings with the API owner. No API or money logic was changed for these tests.
- All six scenes show product use. The artwork uses native captures of the merged redesign with synthetic data. Verify each scene, language and claim against the signed build. Keep private data out of screenshots and review notes.

Before submission, record the following evidence in the team’s private readiness record (or a local `.app-review-readiness.json`). Keep credentials out of Git.

1. Confirm build identifiers, actual update/runtime channels, tester access and a working review profile with a reachable backend. Verify existing store jobs before any retry. Check app access, account deletion and permissions on both installed platforms. Include Android file-picker recovery and iOS keyboard, safe areas, backgrounding and photo access.
2. Verify data collection and retention against every included SDK, privacy URLs and deletion links. Reconcile Play Data safety and App Store privacy labels with actual runtime behavior. Check age ratings, supported territories, app access, developer verification, target SDK, localized support links and any remaining console warnings.
3. Compare screenshots and metadata to the build available on each surface. Confirm test groups and beta review status. Public assets need a separate sign-off. The account holder must resolve any relevant store or region-specific requirements before release.

## Scanner findings

> Rule pack. v2.5.7. Its 118 dated sources were verified between 2026-07-13 and 2026-12-04 (newest 18 days ago). The checks run against this dated snapshot, not the live guideline pages.

The local source scan found zero critical, seven high and two medium signals. It identified Expo, Android and web but missed iOS. The scan does not attest to generated manifests, signed binaries, store forms or account eligibility. Severity below is the tool’s initial classification, including false positives.

| Severity | Pattern | Platform and reference | Disposition and next check |
|---|---|---|---|
| High | BOTH-PLACEHOLDER | Both · [Apple 2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) | `components/LaunchOfferCards.tsx:149` uses friend@example.com as an empty field hint. Keep it as a hint. Check submitted screenshots for placeholder content. |
| High | BOTH-SUBSCRIPTION-HARD-CANCEL | Both · [Apple 3.1.2](https://developer.apple.com/app-store/review/guidelines/#subscriptions) | `lib/refunds.ts:159` describes cancelling a print order in a comment. No subscription or phone cancellation flow here. No code change indicated. |
| High | ANDROID-R8-OPTIMIZATION-MISSING | Android · [Play technical quality](https://support.google.com/googleplay/android-developer/answer/17492799?hl=en) | Native folders are generated. Check release Gradle settings, mapping and DEX results for the signed AAB. Assess optimization against the applicable threshold before changing Expo build settings. |
| High | GOOGLE-DATASAFETY-MISMATCH | Android · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) | `plugins/withOkHttpKeepAlive.js:41` imports React Native networking. That package prefix cannot establish tracking. Audit shipping authentication, push and other SDKs against Play Console. |
| High | GOOGLE-MISSING-PRIVACY-POLICY | Android · [User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) | `app/(tabs)/account.tsx:531` and `app/legal/index.tsx` expose Legal & Privacy. Validate the external URL, no-login access and listing settings. |
| High | ANDROID-OVERLAY-TAPJACKING | Android · [Permissions](https://support.google.com/googleplay/android-developer/answer/9888170?hl=en) | `app.json:40` expressly blocks SYSTEM_ALERT_WINDOW. Confirm the merged release manifest omits it. |
| High | ANDROID-RUNTIME-PERMISSIONS | Android · [Permissions](https://support.google.com/googleplay/android-developer/answer/9888170?hl=en) | `lib/saveMemberQr.ts:58` handles denial and points to Settings. Test deny, retry and save with the platform’s actual media permissions. |
| Medium | ANDROID-RESTORE-CREDENTIALS-REQUIRED | Android · [Play sign-in guidance](https://support.google.com/googleplay/android-developer/answer/17492799?hl=en) | `components/auth/ProviderButtons.tsx:135` starts social sign-in. Check shipped provider support, transfer and sign-out behavior, and applicability of upcoming restore requirements. |
| Medium | GOOGLE-12-TESTER-RULE | Android · [Personal account production access](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) | Verify account type and eligibility in Play Console. This is a production-access check for qualifying accounts. Keep this release on closed testing. |
