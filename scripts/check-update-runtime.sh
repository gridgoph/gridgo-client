#!/usr/bin/env bash
# Proves that a store build carries the runtime its commit computes.
#
# The update workflow (.github/workflows/ota-update.yml) computes each
# release's runtime fingerprint on a clean checkout. The APK and the Play
# bundle get theirs from Gradle, in the middle of the build, after the job has
# staged Firebase, stamped a build number, run prebuild and written the update
# channel, and after Gradle has compiled the plugins that live in
# node_modules. If the two ever differ, no over-the-air update can reach the
# build, and the release job refuses it only at its very end
# ("Record the update runtime"). That is how release 1.0.757 lost both
# Android builds: a Kotlin session marker inside expo-updates' Gradle plugin
# gave every Gradle run a runtime of its own (see fingerprint.config.js).
#
# So this does what the Android release job does, for the APK and for the
# Play bundle, and runs the Gradle task that writes the runtime into the
# build (`:app:createReleaseUpdatesResources`, with every task re-run so the
# plugins are compiled as on a fresh runner). Then it compares. No signing
# key, no secret, no full build: placeholders stand in for the public values,
# because the runtime must not depend on them either.
#
# Needs Java 17 and an Android SDK (ANDROID_HOME), as on ubuntu-latest.
# Leaves android/ behind (gitignored) and restores package.json, which
# prebuild rewrites.
set -euo pipefail

cd "$(dirname "$0")/.."

scratch="$(mktemp -d)"
cp package.json "$scratch/package.json"
cleanup() {
  cp "$scratch/package.json" package.json
  rm -rf "$scratch"
}
trap cleanup EXIT

# The Firebase file the release job stages. Its contents are hashed, so a
# real one is used when given; otherwise a placeholder for this app.
if [ -z "${GOOGLE_SERVICES_JSON:-}" ]; then
  cat > "$scratch/google-services.json" <<'JSON'
{
  "project_info": { "project_number": "0", "project_id": "runtime-check", "storage_bucket": "runtime-check.invalid" },
  "client": [
    {
      "client_info": {
        "mobilesdk_app_id": "1:0:android:0",
        "android_client_info": { "package_name": "ph.gridgo.client" }
      },
      "oauth_client": [],
      "api_key": [{ "current_key": "placeholder" }],
      "services": { "appinvite_service": { "other_platform_oauth_client": [] } }
    }
  ],
  "configuration_version": "1"
}
JSON
  export GOOGLE_SERVICES_JSON="$scratch/google-services.json"
fi

# What the update workflow computes for this commit: a clean tree, no build
# number, no prebuild.
expected="$(env -u GRIDGO_BUILD_NUMBER node scripts/ota-update.mjs runtime android)"
echo "This commit computes runtime $expected"

failed=0

# check <name> <build number> <play bundle: true|false>
check() {
  local name="$1" number="$2" play="$3" channel built
  local public_env=(
    GRIDGO_BUILD_NUMBER="$number"
    EXPO_PUBLIC_API_URL=https://api.invalid
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_placeholder
    EXPO_PUBLIC_CARTO_API_KEY=placeholder
  )
  if [ "$play" = "true" ]; then public_env+=(EXPO_PUBLIC_APP_DISTRIBUTION=play); fi

  echo "::group::$name (build $number)"
  env "${public_env[@]}" npx expo prebuild --platform android --clean --no-install
  channel="$(node scripts/ota-update.mjs channel refs/heads/main "$play")"
  node scripts/ota-update.mjs set-android-channel android/app/src/main/AndroidManifest.xml "$channel"
  sed -i.bak 's/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8/' android/gradle.properties
  rm -f android/gradle.properties.bak
  # expo-updates prints the whole fingerprint (hundreds of KB) on this task,
  # so Gradle's output goes to a file and is shown only if Gradle fails.
  if ! (cd android && env "${public_env[@]}" ./gradlew :app:createReleaseUpdatesResources \
    --no-daemon --max-workers=2 --rerun-tasks) > "$scratch/gradle.log" 2>&1; then
    tail -c 20000 "$scratch/gradle.log"
    echo "::error::Gradle could not compute the $name's update runtime"
    exit 1
  fi
  built="$(cat android/app/build/generated/assets/createReleaseUpdatesResources/fingerprint)"
  echo "::endgroup::"

  if [ "$built" = "$expected" ]; then
    echo "$name on $channel: runtime $built, the same as the commit"
  else
    echo "::error::the $name would carry runtime $built, but this commit computes $expected; over-the-air updates could never reach it. Compare with npx @expo/fingerprint fingerprint:diff (see fingerprint.config.js)."
    failed=1
  fi
}

check APK 101 false
check "Play bundle" 102 true

exit "$failed"
