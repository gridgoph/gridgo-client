#!/usr/bin/env bash
# Prove an `expo export` for an over-the-air update carries the deployed
# public configuration before anything is published.
#
#   scripts/verify-update-bundle.sh <export dir> <android|ios>...
#
# The same checks as scripts/verify-release-apk.sh section 2, for the bundle
# an update ships instead of the one inside an APK. An update replaces the
# JavaScript on every phone it reaches, so a bundle that fell back to the
# loopback API base would break every installed copy at once. Values are
# compared quietly and never printed.
set -euo pipefail

fail() {
  echo "::error::$*" >&2
  exit 1
}

dir="${1:?usage: verify-update-bundle.sh <export dir> <platform>...}"
shift
[ "$#" -gt 0 ] || fail "name at least one platform"

for name in EXPO_PUBLIC_API_URL EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY EXPO_PUBLIC_CARTO_API_KEY; do
  [ -n "${!name:-}" ] || fail "$name is not set"
done

for platform in "$@"; do
  shopt -s nullglob
  bundles=("$dir/_expo/static/js/$platform"/*)
  shopt -u nullglob
  [ "${#bundles[@]}" -gt 0 ] || fail "no $platform bundle in $dir"
  for bundle in "${bundles[@]}"; do
    case "$bundle" in *.map) continue ;; esac
    label="$platform/$(basename "$bundle")"
    grep -aqF -- "$EXPO_PUBLIC_API_URL" "$bundle" ||
      fail "the deployed API URL is not in $label: this update would point every phone at loopback"
    grep -aqF -- "$EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY" "$bundle" ||
      fail "the production Clerk publishable key is not in $label"
    grep -aqF -- "$EXPO_PUBLIC_CARTO_API_KEY" "$bundle" ||
      fail "the CARTO basemap key is not in $label"
    for variable in EXPO_PUBLIC_API_URL EXPO_PUBLIC_APP_DISTRIBUTION; do
      if grep -aqF -- "$variable" "$bundle"; then
        fail "$variable survives in $label: the value was not inlined at bundle time"
      fi
    done
    echo "OK: $label carries the deployed API URL, Clerk key and CARTO key"
  done
done
