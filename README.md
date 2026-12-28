# GRIDGO Client

The business-client app for GRIDGO, a Davao City managed-printing marketplace. It carries a print job from a structured request through artwork QA and proof approval to tracked delivery and the platform-configured issue window.

React Native, Expo Router, NativeWind. [package.json](package.json) owns the dependency versions.

## Icon library

Open [the icon library](docs/icons/index.html) locally to search by name, family, state or component. Select a tile for the source, usage example and SVG or PNG download. The Light and Dark controls preview the same artwork used by the client.

- [The typed catalog](components/icons/library.ts) lists custom components and their variants. Add new artwork there and keep the original component as the editable source. Screens import individual components directly.
- Run `npm run icons` with Node 24 after changing an icon or adding a Lucide import. Commit [the generated index](docs/icons/catalog.js) with the change. `npm run icons:check` checks for drift in CI.
- Run `npm run icons -- --export` for the portable library in `dist/icon-library`. It includes a standalone HTML file, SVG files in both themes, original PNGs, a JSON manifest and the Lucide license. Animated icons export as static states. The progress ring uses a 3-of-5 example.

The catalog covers app-owned interface icons, sign-in marks, Lucide imports and packaged images in `assets/images`. It excludes customer files, payment QR codes, remote logos and dynamically drawn content such as signatures. Google and Facebook marks belong to their respective owners.

## Store artwork

[Review the iPhone and Play screenshot sets](docs/store/README.md) or [compare the six scenes](docs/store/preview.png). The offline artwork tools are separate from the installed app.

## Where this sits

GRIDGO ships one app per role. This repo is the client app only.

| Surface | Repo | Notes |
|---|---|---|
| **Client mobile** | **this repo** | Request, artwork, proof, payment, tracking |
| Rider mobile | separate | Background location and navigation keep it out of this binary |
| Supplier mobile | separate | Time-sensitive actions only; the supplier portal is web |
| Supplier portal, Operations, Super Admin | separate | Next.js responsive web |

All apps share one Clerk application, so a person holding two roles keeps one account. A signed-in user whose role is not `client` is handed off to their own app rather than shown different navigation — there is no role switcher here.

Product requirements, the design system, and the operations model live in the `GRIDGO-TINKER` blueprint repo. `AGENTS.md` in this repo is the working source of truth for design tokens and conventions.

## Getting started

Use Node.js and Expo Go versions compatible with the SDK in `package.json`; see the [Expo SDK 57 requirements](https://docs.expo.dev/versions/v57.0.0/).

```bash
npm install
npm start
```

Day-to-day testing is **Expo Go** (`expo start --go --port 8081`). Open Expo Go on the phone, or press `w` / visit http://localhost:8081 for web.

`npm run android` still builds the USB development client when you need native FCM, lock-screen push, or `gridgoclient://` returns. Export `GOOGLE_SERVICES_JSON` to the captain's Firebase file for that path.

## Scripts

| Command | Does |
|---|---|
| `npm start` | Metro for Expo Go (`expo start --go --port 8081`) |
| `npm run android` | Build and install the USB debug app (`expo run:android`) |
| `npm run ios` | Dev server targeting iOS |
| `npm run web` | Web target — useful for quick layout checks, not a shipping surface |
| `npm run lint` | ESLint via `expo lint` |
| `npm test` | Jest + `@testing-library/react-native` |
| `npm run test:watch` | Same, in watch mode |

Typecheck with `npx tsc --noEmit`. Strict mode is on and `any` is not allowed.

## Layout

```text
app/                 Routes and screens only — no reusable UI, no business logic
  (auth)/            Clerk-backed welcome, sign-in, and sign-up routes
  (tabs)/            Client tab shell: home, orders, new-request, notifications, account
  index.tsx          Launch-state mapping into auth, profile setup, or the app
  onboarding.tsx     Walkthrough available from Settings
  design-system.tsx  Living token and component reference
components/          Reusable UI
constants/           theme.ts (token mirror), fonts.ts, tabs.ts
hooks/               useTheme, useAppFonts
data/                Typed hardcoded content
store/               Zustand stores
lib/                 External service helpers
```

Clerk owns the identity session while `gridgo-api` owns the Client projection. A valid Client session enters Home after any required profile setup; accounts that cannot be adopted stay on sign-in with a clear recovery action.

`app/design-system.tsx` renders every colour token, type step, and base component in both themes. Open it when you need to check a token rather than reading the tables.

## The rules that matter most

Full detail is in `AGENTS.md`, which you should read before any feature. The three most easily broken:

- **Yellow is a finite attention budget.** `#FFDE58` marks one primary action per screen or bounded panel, plus the active stepper step, the selected nav item, and the map route. Navigation, secondary buttons, filters, and inputs stay black, white, or charcoal.
- **Colour never carries meaning alone.** Every status is icon + label + colour, so a screen stays readable in grayscale and to a screen reader.
- **No hard-coded hex values.** Style with NativeWind classes, which resolve per theme. `constants/theme.ts` exists for the places a class cannot reach — the navigation theme, the status bar, map styles.

Light and Dark are the same product with different presentation: identical labels, states, validation, and workflows. On Android pushed screens, including Sign in and New request, tap the title-row gear (**Choose theme**) to select System, Light, or Dark; theme selection is also available in Settings.

## Checkout and money

All amounts are PHP minor units — centavos, as integers. Nothing holds a peso float.

New orders are paid in full by QR transfer, checked by Operations. The server sets the share due up front, and an order keeps the plan it was placed with, so an older one can still have a balance. Cash is offered when the `cash` setting and the order's rules allow it (`lib/cash.ts`), and the server checks again. Pilot Credits are not a way to pay.

At checkout, add the QR transfer screenshot. GRIDGO reads its payment reference automatically; wait for reading to finish, then check or enter the reference yourself if it could not be read. You can view, replace or remove the screenshot. The receipt and reference survive a trip to the address screen within the same app session. The pinned footer shows the total; tapping **Place order** points out missing fields. A submitted receipt awaits Operations' confirmation.

For delivery without an address, checkout can fill a saved address. Check it and use **Change** if needed. If a listing refresh removes an option you selected, choose a current option or tap **Remove unavailable selection**; required groups still need a choice.

## Updates and notifications

Open screens refresh when GRIDGO reports relevant changes and reconcile after reconnecting or returning to the foreground. Order cards and details include the order ID. Push taps wait for sign-in and navigation readiness, then open an accessible order or the Notifications inbox; a rider's message opens that delivery's chat and an Operations message opens its own support thread (or chat history when that thread cannot be read). Android notifications use the audible `gridgo_default` channel; if the phone has silenced it, the notifications card offers the channel's settings. Foreground updates work independently of push permission; see [Live resource updates](docs/REALTIME_UPDATES.md) for implementation guidance.

The notification bell is on every signed-in screen: the Notifications tab on tab screens, and a header bell on pushed screens that opens the inbox over the current screen. Each new update while the app is open swings the bell and plays a short chime once (one chime per burst of updates; nothing for what arrived while the app was in the background). The chime follows the phone's silent mode and can be turned off in Settings > App sounds (the same switch mutes the soft ping when a receipt prints); reduce motion keeps the bell still, and a screen reader hears the update instead.

## App updates

A Google Play build never does any of this; see [Google Play bundle](#google-play-bundle).

A release APK looks for a newer GitHub Release on launch and on return to the foreground (at most every four hours) and offers the landing site's APK. **Later** quiets that version until the next day. The first launch of a newer build confirms the update. Expo Go and development builds skip the check; to see the prompt there, pretend to be an older build:

```bash
EXPO_PUBLIC_UPDATE_CHECK_FORCE_VERSION_CODE=1 npm start -- --clear
```

Restart with a later number (for example the current release's) to see "Update completed". `--clear` matters: the value is inlined at bundle time, and Metro's cache would keep the old one.

Every decision the check makes is logged to Metro in a development build, one `[update-check]` line each: which build it compared (or `off: … EXPO_PUBLIC_UPDATE_CHECK_FORCE_VERSION_CODE is not set` when the override never reached the bundle), what GitHub answered, and whether the release was offered. If the prompt does not appear, those lines say why. A **Later** from an earlier run is remembered on the phone for the rest of that day; clear Expo Go's storage for the project to see the prompt again.

## iPhone build and TestFlight

The iPhone app builds on a GitHub-hosted Mac (`xcode-27`, Xcode 27.2; from April 2027 App
Store Connect takes only builds made with the iOS 27 SDK), because the repository is public
and those minutes are free and uncapped while the Expo plan's iOS builds run out.
**Actions → iOS TestFlight → Run workflow** runs `eas build --local` with the `production`
profile in `eas.json` (an App Store build; EAS still holds the signing certificate and
profile and raises the build number by one each time) and then uploads the IPA to App Store
Connect with `xcrun altool`. Untick **submit_to_testflight** to build only. The run summary
names the version, the build number and the iOS SDK. Nothing reaches the App Store listing
or review from here.

What the iPhone build has that Android does not:

- **Sign in with Apple** on Sign In, above Google (`components/auth/AppleButton.ios.tsx`,
  `lib/appleSignIn.ts`). It lands through `completeClerkAuth` like every other sign-in, and a
  new person finishes on Finish signing up, as with Google. Android and the web draw nothing.
- **Push through Firebase.** The API sends through FCM, which cannot address the APNs token
  expo-notifications returns on iOS, so the iPhone registers Firebase's FCM token instead
  (`lib/firebaseMessaging.ios.ts`). `@react-native-firebase` is linked on iOS only
  (`react-native.config.js`); Android push is unchanged. A build without
  `GoogleService-Info.plist` leaves Firebase out and registers the APNs token as before.
- **App Store settings** in `app.json` and `plugins/withIosStoreBuild.js`: iPhone only (no
  iPad), a GRIDGO sentence for every permission, no background audio mode, the
  export-compliance answer, and dynamic frameworks for Firebase.
- **UIKit scenes** in `plugins/withIosSceneSupport.js`: built with Xcode 27, the app does not
  open on iOS 27 without them. The same file keeps the running app when iOS drops its window
  in the background and gives it a new one; Expo alone would start React Native a second time
  (https://github.com/expo/expo/issues/55145). The build stops when Expo changes that code, and
  the file says what to do then. It counts for the iPhone's update runtime only
  (`fingerprint.config.js`).

The workflow needs, once:

| Where | Name | What |
|---|---|---|
| GitHub secret | `EXPO_TOKEN` | An Expo access token for the `felyciaaa` account. |
| GitHub secret | `ASC_API_KEY_P8` | App Store Connect API key (Users and Access → Integrations → Team Keys, role App Manager): the `.p8` file's text. |
| GitHub secret | `ASC_KEY_ID` | That key's Key ID. |
| GitHub secret | `ASC_ISSUER_ID` | The Issuer ID shown above the key list. |
| GitHub variable | `ASC_APP_ID` | The app's Apple ID (App Store Connect → the app → App Information). Not secret. |
| GitHub secret | `GOOGLE_SERVICE_INFO_PLIST_BASE64` | The Firebase `GoogleService-Info.plist` for `ph.gridgo.client`, base64-encoded. Never commit it. |

`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` and `EXPO_PUBLIC_CARTO_API_KEY`
come from the repository secrets the Android release already uses; the workflow copies them
to the EAS `production` environment as Sensitive variables before each build, and the local
build reads them back from there. The Firebase file is decoded into a private temp file on
the runner instead, because a local build cannot read an EAS Secret file variable.
`app.config.ts` refuses a store build that is missing any of them or the Firebase file
(`iosStoreBuildProblems`). The App Store Connect key lets EAS check the signing credentials
and lets altool upload.

To try the iPhone build locally, drop `GoogleService-Info.plist` in the repo root (it is
gitignored) or point `GOOGLE_SERVICE_INFO_PLIST` at it, then `npx expo prebuild -p ios` on
a Mac. Sign in with Apple and Firebase need a development build; Expo Go has neither.

## Android emulator API URL

From the **Android emulator**, `127.0.0.1` is the emulator itself. Use:

```bash
EXPO_PUBLIC_API_URL=http://10.0.2.2:8787 npm start
```

Physical device / Expo Go on phone: use the host LAN IP (e.g. `http://192.168.1.55:8787`).


### Release notifications

After the Android workflow uploads the APK and publishes the latest GitHub Release
on a push to `main`, `scripts/announce-release.mjs` broadcasts the released version.
Firstmate configures the repository secret `RELEASE_ANNOUNCE_TOKEN` with the same
value as the API environment variable. Deploy the API release-announcement route
and migration first. Missing configuration skips with a notice; delivery failures
warn in the job summary without failing the published release. Manual APK dispatches
never broadcast. `lib/releasePush.ts` recognizes the fixed public release copy and
opens this app's existing download URL on a push tap, including while signed out.
A Google Play build ignores that tap's download and leaves the push in the inbox.

Before eligible Play and TestFlight uploads, the workflow durably saves a pending
notice. Failed metadata creation or persistence blocks that store upload. A
scheduled workflow checks store availability every 30 minutes, expires pending
records after seven days, and uses the API's existing de-duplication. Play queues notices only for
closed-track uploads and waits for that exact build to be published and fully
rolled out there. TestFlight requires processing, approved beta review, and access
for at least one assigned external group plus readiness for every assigned group. See
[store release notices](docs/STORE_RELEASE_NOTICES.md) for the signals, conservative
trade-offs, dry runs, and exact Supplier/Rider porting instructions.

### Google Play bundle

The side-load APK is unchanged: every push to `main` still builds it, puts it on the
download page, publishes the GitHub Release and broadcasts the release push. The Play
bundle is an extra build that you start by hand. You upload it to Play Console yourself,
or let the run upload it to closed or internal testing (see below).

1. In GitHub, open **Actions → Android release APK → Run workflow**. Choose `main`,
   select **play_bundle**, and run it.
2. When the run is green, open its summary and download the `gridgo-client-<version>-<sha>-play`
   artifact. The zip holds `gridgo-client-<version>-<sha>.aab`. The summary also shows the versionCode.
3. In Play Console, open **GRIDGO Client → Testing → Internal testing → Create new release**,
   upload the `.aab`, and roll it out to your testers.

That run builds `./gradlew bundleRelease` with the same upload key and public
configuration as the APK. `scripts/verify-release-apk.sh` checks it the same way: the
signer must match the keystore alias, and the API URL, Clerk and CARTO keys must be
inlined in `base/assets/index.android.bundle`. Unless **submit_to_play** is selected,
the run publishes nothing: no APK, no landing-site upload, no GitHub Release, no release push and no What's new record. The
artifact is kept for 30 days.

A Play build from `main` carries the native `production-play` update channel.
Client checks that channel even if an over-the-air update loses the JavaScript
flag `EXPO_PUBLIC_APP_DISTRIBUTION=play`. The flag also identifies Play builds on
the shared preview channel. Both testing and production installs register for
Play notices, hide APK updates and open the app’s Play listing. Sideloaded APKs
keep their download prompt.

**versionCode.** Play accepts only a versionCode higher than every one it has seen for
the app. The versionCode is the workflow's run number (`GRIDGO_BUILD_NUMBER`, see
`app.config.ts`). APK runs and Play runs share one counter, and each new run gets a
higher number, so a new Play run always has a higher versionCode than the last bundle
you uploaded. Upload bundles oldest first. Do not upload a bundle from an older run after
a newer one. A **Re-run** keeps the original run's number, so start a new run instead.
GitHub restarts the count if the workflow file is renamed or replaced, so keep the file
where it is.

**Upload to a testing track automatically.** Select **submit_to_play** as well as
**play_bundle** when you run the workflow, and pick **play_track**: `closed` (the default,
Play's `alpha` track) or `internal`. The run builds and verifies the bundle as above and
keeps the artifact. Then `scripts/play-release-notes.mjs` uploads that same `.aab` straight
to Google Play with the Google Play Developer API, in a single edit: it uploads the bundle,
makes it the track's release with status `completed` and the version's release notes, and
commits. The bundle and its notes land together, so a release never shows up on Play
without notes. The upload takes under a minute. The run summary says when the bundle was
submitted. **submit_to_play** does nothing without **play_bundle**, and the APK path is
unchanged.

- The build runs in GitHub Actions with the upload key, and the upload goes from the same
  runner. Nothing goes through Expo: no EAS Submit queue, no `EXPO_TOKEN`, and no keystore
  leaves GitHub. (It used to go through EAS Submit, whose free queue held bundles for up
  to an hour at US peak hours, long enough for the job timeout to kill runs before their
  notes were set.)
- This workflow uploads to testing tracks only. For a public release, use the separate
  [Google Play production promotion](#google-play-production-promotion). Google reviews
  closed releases before testers can get them.
- The step needs one repository secret: `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (the Play
  service account's JSON key, with release permission for testing tracks). The key is
  written to a mode-600 file under `$RUNNER_TEMP`, outside the workspace, for that step
  only. It is never printed, and it is removed when the step ends. Neither the key nor the
  access token reaches the log.
- The notes are the version's What's new (the pending `whats-new/` notes, or the newest
  release in `WHATS_NEW.md`), newest first, in whole lines within Play's 500-character
  limit for en-US. The script reads the notes back from Play in a fresh edit, and the run
  summary shows them.
- Without `PLAY_BUNDLE_PATH`, the same script only sets the notes on a release Play
  already has, for example one uploaded by hand.
- The versionCode is the run number, so every upload is newer than the last one and
  testers get it as an automatic update.
- If the upload fails, the run fails and nothing is committed to Play, but the artifact is
  still there to upload by hand.

### Google Play production promotion

Start with the exact version code tested through closed testing (`alpha`). In GitHub
Actions, open **Promote Android bundle to Google Play production → Run workflow** and
choose `main`. The workflow reuses `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. The service account
needs the Play Console **Release to production, exclude devices, and use Play App Signing**
permission for GRIDGO Client. Complete any first-release requirements in Play Console
before running it. [Play Console permissions](https://support.google.com/googleplay/android-developer/answer/9844686),
[release setup](https://support.google.com/googleplay/android-developer/answer/9859348).

1. Run a **dry run** with `dry_run` enabled. Enter the tested `version_code` and type
   `RELEASE <version_code> TO PRODUCTION` with the number substituted exactly. Set
   `rollout` to `1.0` for a full release or a fraction from `0.01` to below `1.0`
   for a staged update. Play requires a full rollout for the first public release.
2. Open the run summary. Check the version code, rollout, and release-note languages.
   The workflow uses the notes already on the closed release. If the summary shows a
   production release in review or in progress, the workflow requires explicit
   replacement. If you intend to replace it, run another dry run with
   `replace_in_review` enabled. Replacing a release in review uses Play's app-wide
   cancel-and-resubmit behavior. [Google Play commit behavior](https://developers.google.com/android-publisher/api-ref/rest/v3/edits/commit).
3. Once the dry run validates, dispatch again from `main` with the same inputs and
   `dry_run` disabled. The workflow checks the current Play state again. A summary with
   **Committed: Yes** means Play accepted the edit. Check **Publishing overview** for
   review progress and publish manually there if managed publishing is enabled. If the
   commit is unconfirmed, check Play Console before retrying. [Managed publishing](https://support.google.com/googleplay/android-developer/answer/9859654).

To **halt a staged rollout**, open **Play Console → GRIDGO Client → Production → Releases**.
On the affected version, select **Manage rollout → Halt rollout**. This stops new users
from receiving that version. Users who already received it stay on it. [Google Play staged rollouts](https://support.google.com/googleplay/android-developer/answer/6346149).

## Releasing a fix over the air

A JavaScript-only fix can reach the builds already on phones in minutes through
[EAS Update](https://docs.expo.dev/eas-update/introduction/), without a new store build or
review. Store submission itself stays manual: App Store review and Play production
promotion are unchanged.

**When it is allowed.** JavaScript, screens, copy and bundled images and fonts only. A
change needs a full build (APK, Play bundle, TestFlight) when it adds, removes or upgrades
a package with native code, upgrades the Expo SDK, changes a config plugin or a permission,
or changes an `app.json` field that reaches native code (name, icon, splash, scheme, plugin
options), the Firebase files or `eas.json`. Apple allows downloaded JavaScript only when it
does not change the app's primary purpose from what was submitted for review: a fix or an
improvement to an existing flow, never a new kind of app or a feature that would have needed
review. You do not have to judge the native part yourself. `runtimeVersion` uses the
`fingerprint` policy (`fingerprint.config.js` says what is left out of it), so every build
carries a hash of its native side, and EAS serves an update only to builds with the same
hash.

**How it is published.** `.github/workflows/ota-update.yml` runs after every successful
Android release run from a push to `main`, and publishes that release: the same commit,
stamped with the same build number, so a phone that takes it reads `1.0.<run>` like the
APK of that run. Every store build records the runtime it shipped as a git tag
(`ota-runtime/<channel>/<platform>/<runtime>`; do not delete them). A channel and platform
takes the release only if a build made before it carries the same runtime. When native
code changed, nothing is published, and the run summary says a full build is needed. The
summary table shows each decision and, after publishing, each update group.

| Channel | Builds | Bundle |
|---|---|---|
| `production` | the side-load APK from `main`, and every TestFlight build | side-load (update prompt on) |
| `production-play` | the Play bundle from `main` | `EXPO_PUBLIC_APP_DISTRIBUTION=play` |
| `preview` | APK or Play runs from any other branch | nothing is published here |

A phone checks on launch without waiting (`fallbackToCacheTimeout: 0`), downloads in the
background, and runs the update from the next launch. Builds from before this setup have no
expo-updates and cannot take an update; the first APK, Play bundle and TestFlight build
after it are the first that can.

**By hand.** **Actions → Over-the-air update → Run workflow** republishes the latest
successful release from `main`. `dry_run` is on by default: the run decides, bundles and
verifies (the API URL, Clerk and CARTO keys must be inlined, as in the APK) and publishes
nothing. Turn it off, from `main` only, to publish, for example to retry a publish that
failed.

**Check.** With an Expo token for the project (`EXPO_TOKEN=...` or `npx eas-cli@24.12.1 login`):

```bash
npx eas-cli@24.12.1 channel:view production
npx eas-cli@24.12.1 update:list --branch production --limit 5
```

**Roll back.** Republish the previous update group (from `update:list` or the earlier run's
summary), or send phones back to the code their build shipped with:

```bash
npx eas-cli@24.12.1 update:republish --group <previous group id> --message "Roll back to <version>"
npx eas-cli@24.12.1 update:roll-back-to-embedded --channel production --platform android \
  --runtime-version <runtime from the run summary> --message "Roll back to the build"
```

Either applies from each phone's next launch. Then fix forward with a normal merge to
`main`.
