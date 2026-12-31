# iPhone simulator check (temporary)

Builds the release app on a GitHub-hosted Mac (`macos-26`, Xcode 26.6), opens it signed out on a new simulator, and photographs the welcome and sign-in screens in light and dark. For internal QA on a throwaway branch. Do not merge it.

## What it proves

- The app builds, installs and stays open, with the right name and bundle identifier.
- It gets past the splash and the opening animation: the welcome button can be tapped and opens sign-in, which has its email and password fields.
- Light and dark follow the phone.

The run is one pass with a time limit. It uses no repository secret, signing account, GRIDGO server or customer data. The sign-in key and API address are made up when it builds and point at `.invalid`, so every request fails. An offline notice in a picture is therefore expected.

The `qa-ios-simulator` artifact holds only the pictures and `summary.md`, for 3 days. If the check fails, `failure-light.png` or `failure-dark.png` shows the screen it stopped on.

## What it does not prove

- **Anything after sign-in**, including products, quotes, cart and checkout. Those need an account and a server. Their Jest tests cover the logic, not the iPhone screens.
- **A real iPhone is needed for:** push notifications, camera, Face ID, calls and microphone, real location, Google or Apple sign-in, opening bank or wallet apps, the photo and file pickers with real files, returning to the app after iOS closes it, speed, battery, and installing from TestFlight.
- Pictures show the simulator’s own clock, so two runs are not identical pixel for pixel.

## Run it

A push to the GitHub branch `qa/ios-simulator-client` starts the run, and nothing else does. Push only when a run is wanted. To check other work, bring that work into this branch first.

## The other apps

The rider app has its own copy, because without the sign-in service it shows different screens. The shop app has none yet. Read what its signed-out launch shows before copying this one.
