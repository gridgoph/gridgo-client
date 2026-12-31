# iPhone simulator check (temporary)

Builds the release app on a GitHub-hosted Mac (`macos-26`, Xcode 26.6), opens it signed out on a new simulator, and photographs the welcome and sign-in screens in light and dark. It also tries to catch the opening animation. For internal QA on a throwaway branch. Do not merge it.

## What it proves

- The app builds, installs and stays open, with the right name and bundle identifier.
- It gets past the splash and the opening animation: the welcome button can be tapped and opens sign-in, which has its email and password fields.
- Light and dark follow the phone. The built app must say `UIUserInterfaceStyle` is `Automatic`. The script sets the simulator before each cold launch, reads the setting back before and after, and the test checks Apple’s Settings on screen first.

The run is one pass with a time limit. It uses no repository secret, signing account, GRIDGO server or customer data. The sign-in key and API address are made up when it builds and point at `.invalid`, so every request fails. An offline notice in a picture is therefore expected.

The `qa-ios-simulator` artifact holds only the pictures and `summary.md`, for 3 days. If the check fails, `failure-light.png` or `failure-dark.png` shows the screen it stopped on.

If dark fails, the message says whose fault it is:

- **“would not switch”, “left dark” or “the phone is not in dark mode”:** the simulator. It says nothing about the app.
- **“does not follow the phone’s light or dark setting”:** the build is pinned to one mode.
- **“wrong theme”:** the app. `phone-dark.png` shows the phone was dark when it opened.

## The opening

| From the overlay appearing | What shows |
|---|---|
| 0.3 to 0.9 s | The first dot. It waits up to 0.6 s for the sound |
| +0.84 s | Yellow starts to fill the screen |
| +1.54 s | GRIDGO starts to fade in, and is solid 0.35 s later |
| for 0.45 to 0.85 s | GRIDGO held, then it fades out |

These come from `lib/brandIntroTiming.ts`.

After each mode’s own test, `testOpeningLight` or `testOpeningDark` opens the app again and takes screenshots for up to 12 seconds, 80 at most. It uses only Xcode’s public test tools. It taps the app’s Home Screen icon, because Xcode’s own launch waits for the app to settle and can return after the animation. If it cannot find the icon, it falls back to that launch. This is not a video, and the app and its animation are not changed.

`opening.mjs` then reads the pixels and keeps at most two pictures for each mode:

- `opening-held-*.png`: GRIDGO on the yellow field, dark GRID and yellow GO. This frame is the same in light and dark by design.
- `opening-dots-*.png`: the dots on the light or dark page. This is the one that shows the mode.
- `opening-field-*.png`: only when there is no held frame. The yellow field was caught, but not with a solid GRID and yellow GO. It may be mid-fade or it may be wrong, so look at it.

**A missed opening never fails the run.** `summary.md` says for each mode whether the held frame was seen. “Not seen” with no `opening-field` picture means the screenshots missed it. It says nothing about the animation, and it is not proof of the opening. Check that on a phone instead.

The other screenshots can show the Home Screen. They are deleted on the Mac and never uploaded.

## What it does not prove

- **Anything after sign-in**, including products, quotes, cart and checkout. Those need an account and a server. Their Jest tests cover the logic, not the iPhone screens.
- **A real iPhone is needed for:** push notifications, camera, Face ID, calls and microphone, real location, Google or Apple sign-in, opening bank or wallet apps, the photo and file pickers with real files, returning to the app after iOS closes it, speed, battery, and installing from TestFlight.
- How smooth the opening is, its sound, or its reduced-motion version.
- Pictures show the simulator’s own clock, so two runs are not identical pixel for pixel.

## Run it

A push to the GitHub branch `qa/ios-simulator-client` starts the run, and nothing else does. Push only when a run is wanted. To check other work, bring that work into this branch first.

## The other apps

The rider app has its own copy, because without the sign-in service it shows different screens. The shop app has none yet. Read what its signed-out launch shows before copying this one.
