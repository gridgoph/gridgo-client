#!/usr/bin/env bash
# Proves that the APK and the Play bundle carry the update runtime their
# commit computes.
#
# The update workflow (.github/workflows/ota-update.yml) computes a release's
# runtime fingerprint on a clean checkout, and EAS serves an update only to
# builds with that runtime. Release 1.0.757's APK and Play bundle carried
# other ones, because expo-updates fingerprinted them in the middle of the
# Gradle build, after Gradle had written into node_modules:
# @react-native-masked-view's build.gradle rewrites its own
# AndroidManifest.xml, and the Kotlin compiler leaves a session marker with a
# random name in expo-updates' Gradle plugin. The release job now fixes the
# runtime before Gradle runs and hands it over as
# EXPO_UPDATES_FINGERPRINT_OVERRIDE, the way `eas build` does.
#
# This repeats that job for the APK and for the Play bundle:
#
# 1. the commit's runtime, on the clean checkout ("Compute this commit's
#    update runtime");
# 2. per build, with node_modules still as `npm ci` left it: build number,
#    prebuild, channel and Gradle heap, then the runtime the build will carry
#    ("Fix the update runtime before Gradle runs"), which must equal 1;
# 3. per build, Gradle's `:app:createReleaseUpdatesResources` with that
#    override, the task that writes the runtime into the build, whose output
#    must equal 1 as well.
#
# Step 2 runs for both builds before any Gradle run, because the first Gradle
# run rewrites node_modules for good and each release build starts from a
# fresh `npm ci`. No signing key, no secret, no full build: placeholders
# stand in for the public values, since the runtime must not depend on them.
#
# Needs Java 17 and an Android SDK (ANDROID_HOME), as on ubuntu-latest, and a
# node_modules no Gradle build has touched (a fresh `npm ci`). Leaves android/
# behind (gitignored) and restores package.json, which prebuild rewrites.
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

# 1. What the update workflow computes for this commit.
expected="$(env -u GRIDGO_BUILD_NUMBER node scripts/ota-update.mjs runtime android)"
echo "This commit computes runtime $expected"

failed=0

# name|build number|Play bundle
builds=("APK|101|false" "Play bundle|102|true")

# Sets public_env to the release job's build environment for one build.
build_env() {
  local number="$1" play="$2"
  public_env=(
    GRIDGO_BUILD_NUMBER="$number"
    EXPO_PUBLIC_API_URL=https://api.invalid
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_placeholder
    EXPO_PUBLIC_CARTO_API_KEY=placeholder
  )
  if [ "$play" = "true" ]; then public_env+=(EXPO_PUBLIC_APP_DISTRIBUTION=play); fi
}

# The release job's writes ahead of Gradle; prints the build's channel.
prepare() {
  local play="$1" channel
  env "${public_env[@]}" npx expo prebuild --platform android --clean --no-install >&2
  channel="$(node scripts/ota-update.mjs channel refs/heads/main "$play")"
  node scripts/ota-update.mjs set-android-channel android/app/src/main/AndroidManifest.xml "$channel" >&2
  sed -i.bak 's/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8/' android/gradle.properties
  rm -f android/gradle.properties.bak
  echo "$channel"
}

report() {
  local what="$1" runtime="$2"
  if [ "$runtime" = "$expected" ]; then
    echo "$what: runtime $runtime, the same as the commit"
  else
    echo "::error::$what: runtime $runtime, but this commit computes $expected; over-the-air updates could never reach it. Compare the two trees with npx @expo/fingerprint fingerprint:diff (see fingerprint.config.js)."
    failed=1
  fi
}

# 2. Every build's runtime, before any Gradle run.
declare -A fixed
for build in "${builds[@]}"; do
  IFS='|' read -r name number play <<< "$build"
  build_env "$number" "$play"
  echo "::group::$name (build $number): prebuild and channel"
  channel="$(prepare "$play")"
  fixed[$name]="$(env "${public_env[@]}" node scripts/ota-update.mjs runtime android)"
  echo "::endgroup::"
  report "The $name on $channel, fixed before Gradle" "${fixed[$name]}"
done

# 3. What Gradle writes into each build with that runtime handed over.
for build in "${builds[@]}"; do
  IFS='|' read -r name number play <<< "$build"
  build_env "$number" "$play"
  echo "::group::$name (build $number): Gradle"
  channel="$(prepare "$play")"
  # Gradle's output goes to a file, shown only if Gradle fails: without an
  # override expo-updates prints its whole fingerprint, hundreds of KB.
  if ! (cd android && env "${public_env[@]}" EXPO_UPDATES_FINGERPRINT_OVERRIDE="${fixed[$name]}" \
    ./gradlew :app:createReleaseUpdatesResources --no-daemon --max-workers=2) > "$scratch/gradle.log" 2>&1; then
    tail -c 20000 "$scratch/gradle.log"
    echo "::error::Gradle could not write the $name's update runtime"
    exit 1
  fi
  echo "::endgroup::"
  report "The $name as Gradle builds it on $channel" \
    "$(cat android/app/build/generated/assets/createReleaseUpdatesResources/fingerprint)"
done

exit "$failed"
