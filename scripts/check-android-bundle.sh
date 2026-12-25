#!/usr/bin/env bash
# Proves that the app's JavaScript still bundles for Android, as the APK and as
# the Play bundle.
#
# scripts/check-update-runtime.sh proves this too, inside its Gradle task. A
# pull request that cannot change the update runtime skips that script and runs
# this instead: the program that task calls, with the same values, without
# prebuild, Gradle or Java. The type check does not see everything it does: a
# required picture that is missing, for one.
set -euo pipefail

cd "$(dirname "$0")/.."

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

# As the generated android/app/build.gradle finds it.
entry="$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" android absolute)"

bundle() {
  local out="$1"
  shift
  mkdir "$scratch/$out"
  # The override is only there so that no runtime is computed; nothing reads it.
  env EXPO_UPDATES_FINGERPRINT_OVERRIDE=not-checked \
    EXPO_PUBLIC_API_URL=https://api.invalid \
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_placeholder \
    EXPO_PUBLIC_CARTO_API_KEY=placeholder \
    "$@" node node_modules/expo-updates/utils/build/createUpdatesResources.js \
    android "$PWD" "$scratch/$out" all "$entry" > "$scratch/$out.log" 2>&1
}

bundle apk GRIDGO_BUILD_NUMBER=101 &
apk=$!
bundle play GRIDGO_BUILD_NUMBER=102 EXPO_PUBLIC_APP_DISTRIBUTION=play &
play=$!

failed=0
report() {
  local name="$1" out="$2" pid="$3"
  if wait "$pid" && [ -s "$scratch/$out/app.manifest" ]; then
    echo "$name: the JavaScript bundles"
  else
    tail -c 20000 "$scratch/$out.log"
    echo "::error::$name: the JavaScript does not bundle for Android"
    failed=1
  fi
}
report "The APK" apk "$apk"
report "The Play bundle" play "$play"

exit "$failed"
