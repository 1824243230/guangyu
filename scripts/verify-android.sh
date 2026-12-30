#!/usr/bin/env bash
# Build a separate test runner for a disposable Android emulator. No test bridge in the app.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-$PWD/.toolchain/jdk}"
export PATH="$JAVA_HOME/bin:$PATH"
sdk="${BUILD_SDK:-$PWD/.toolchain/sdk}"
tools="$sdk/build-tools/36.0.0"
platform="$sdk/platforms/android-36/android.jar"
signing="${SIGNING_DIR:-$PWD/.toolchain/signing}"
mkdir -p android/build
scratch=$(mktemp -d "$PWD/android/build/smoke.XXXXXX")
cleanup() { rm -rf -- "$scratch"; }
trap cleanup EXIT
mkdir "$scratch/classes" "$scratch/assets"
node --input-type=module -e 'import {writeFileSync} from "node:fs"; import {makeDng} from "./tests/raw-fixture.mjs";
  writeFileSync(process.argv[1], makeDng(4100,2160))' "$scratch/assets/test.dng"
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$scratch/classes" tests/android/GallerySmoke.java
"$tools/aapt2" link --manifest tests/android/AndroidManifest.xml -I "$platform" -A "$scratch/assets" -0 dng -o "$scratch/test.apk"
"$tools/d8" --release --min-api 26 --lib "$platform" --output "$scratch" "$scratch/classes/com/guangyu/smoke/"*.class
zip -q -X -0 -j "$scratch/test.apk" "$scratch/classes.dex"
"$tools/zipalign" 4 "$scratch/test.apk" "$scratch/aligned.apk"
"$tools/apksigner" sign --ks "$signing/guangyu.p12" --ks-pass "file:$signing/password.txt" --ks-key-alias guangyu \
  --v4-signing-enabled false --out "$scratch/smoke.apk" "$scratch/aligned.apk"
"$tools/apksigner" verify "$scratch/smoke.apk"
if [[ "${1:-}" = --build-only ]]; then echo 'Android instrumentation runner compiled and verified.'; exit; fi

serial="${1:-}"
if [[ ! "$serial" =~ ^emulator-[0-9]+$ ]] || [[ "$(adb -s "$serial" shell getprop ro.kernel.qemu | tr -d '\r')" != 1 ]]; then
  echo 'Use a clean, disposable AVD. Usage: bash scripts/verify-android.sh emulator-5554' >&2
  exit 1
fi
avd() { adb -s "$serial" "$@"; }
current_override() {
  avd shell wm "$1" | tr -d '\r' | awk '/Override/ {print $NF}'
}
size=$(current_override size)
density=$(current_override density)
hint=$(avd shell settings get secure immersive_mode_confirmations | tr -d '\r')
restore_avd() {
  avd shell wm size "${size:-reset}" >/dev/null || true
  avd shell wm density "${density:-reset}" >/dev/null || true
  case "$hint" in
    null) avd shell settings delete secure immersive_mode_confirmations >/dev/null || true ;;
    '') avd shell "settings put secure immersive_mode_confirmations ''" >/dev/null || true ;;
  esac
  avd uninstall com.guangyu.smoke >/dev/null || true
  cleanup
}
avd install -r dist/Guangyu.apk
avd install -t -r "$scratch/smoke.apk"
trap restore_avd EXIT
# A fresh AVD may route the first Back key to Android's full-screen tutorial.
# Exercise Back in the app and restore the tutorial state on exit.
if [[ -z "$hint" || "$hint" == null ]]; then
  avd shell settings put secure immersive_mode_confirmations confirmed
fi
avd shell input keyevent KEYCODE_WAKEUP
avd shell wm dismiss-keyguard
avd shell dumpsys webviewupdate | grep 'Current WebView package' || true
if (( $(avd shell getprop ro.build.version.sdk | tr -d '\r') >= 28 )); then
  # This test disables WebView only for one instrumentation process. The
  # normal smoke checks below must launch in a fresh, working process.
  timeout 60 adb -s "$serial" shell am instrument -w -e noWebView true com.guangyu.smoke/.GallerySmoke | tee "$scratch/unavailable"
  grep -q 'WebView unavailable recovery screen OK' "$scratch/unavailable"
  grep -q 'Guangyu smoke PASS' "$scratch/unavailable"
fi
for config in '1080x2340 440' '1200x1920 240'; do
  read -r pixels dpi <<< "$config"
  echo "Running Android smoke test at $pixels / $dpi dpi"
  avd shell wm size "$pixels"
  avd shell wm density "$dpi"
  sleep 2
  timeout 180 adb -s "$serial" shell am instrument -w com.guangyu.smoke/.GallerySmoke | tee "$scratch/result"
  grep -q 'Guangyu smoke PASS' "$scratch/result"
  photo=$(tr -d '\r' < "$scratch/result" | sed -n 's/^PHOTO \(photo-[A-Za-z0-9-]*\)$/\1/p')
  [[ -n "$photo" ]]
  timeout 90 adb -s "$serial" shell am instrument -w -e reopen "$photo" com.guangyu.smoke/.GallerySmoke | tee "$scratch/reopen"
  grep -q 'Guangyu smoke PASS' "$scratch/reopen"
done
