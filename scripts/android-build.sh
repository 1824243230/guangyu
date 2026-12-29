#!/usr/bin/env bash
# Compiles and verifies a universal standalone APK without Gradle or network access.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-$PWD/.toolchain/jdk}"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$PWD/.toolchain/sdk}}"
TOOLS="$SDK/build-tools/36.0.0"
platform="$SDK/platforms/android-36/android.jar"
if [[ ! -x "$JAVA_HOME/bin/javac" || ! -x "$TOOLS/aapt2" || ! -f "$platform" ]]; then
  echo 'Run bash scripts/android-setup.sh or set JAVA_HOME and ANDROID_HOME first.' >&2
  exit 1
fi
web="${WEB_DIR:-web}"
test -f "$web/index.html" && test -f "$web/assets/icon.png" || {
  echo "Expected index.html and assets/icon.png under $web" >&2
  exit 1
}

mkdir -p android/build dist
work=$(mktemp -d "$PWD/android/build/tmp.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/classes" "$work/res/drawable-nodpi"
if [[ -f tests/CaptureDraftTest.java ]]; then
  javac --release 8 -d "$work/test" android/src/com/guangyu/gallery/CaptureDraft.java tests/CaptureDraftTest.java
  java -ea -cp "$work/test" com.guangyu.gallery.CaptureDraftTest
fi
if [[ -f tests/CardPngTest.java ]]; then
  javac --release 8 -d "$work/test" android/src/com/guangyu/gallery/CardPng.java tests/CardPngTest.java
  java -ea -Djava.awt.headless=true -cp "$work/test" com.guangyu.gallery.CardPngTest
fi
cp -R android/res/. "$work/res"
src=android/src/com/guangyu/gallery
javac --release 8 -encoding UTF-8 -d "$work/test" "$src"/{LanAddress,CameraFtp,PeerLink,LightLink,TransferInbox,PtpLink,NikonCamera,NikonPhoto,PhotoDraft,JpegDraft}.java \
  tests/{LanAddress,CameraFtp,PeerLink,LightLink,TransferInbox,TransferFlow,PtpLink,NikonCamera,NikonPhoto,JpegDraft}Test.java
for suite in LanAddress CameraFtp PeerLink LightLink TransferInbox TransferFlow PtpLink NikonCamera NikonPhoto JpegDraft; do
  java -ea -Djava.awt.headless=true -cp "$work/test" "com.guangyu.gallery.${suite}Test"
done
cp "$web/assets/icon.png" "$work/res/drawable-nodpi/icon.png"
"$TOOLS/aapt2" compile --dir "$work/res" -o "$work/res.zip"
"$TOOLS/aapt2" link --manifest android/AndroidManifest.xml -I "$platform" \
  -A "$web" -o "$work/app.apk" "$work/res.zip"
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$work/classes" \
  android/src/com/guangyu/gallery/*.java
"$TOOLS/d8" --release --min-api 26 --lib "$platform" --output "$work" \
  "$work/classes/com/guangyu/gallery/"*.class
# Match aapt2's stable timestamps so the same inputs and signing key reproduce the APK.
export TZ=UTC
touch -t 198001010000 "$work/classes.dex"
zip -q -X -0 -j "$work/app.apk" "$work/classes.dex"
"$TOOLS/zipalign" 4 "$work/app.apk" "$work/aligned.apk"

# Keep the signing identity away from packaged files and reuse it for future updates.
signing="${SIGNING_DIR:-$PWD/.toolchain/signing}"
key="$signing/guangyu.p12"
password="$signing/password.txt"
if [[ ! -e "$key" && ! -e "$password" ]]; then
  (
    umask 077
    mkdir -p "$signing"
    head -c 36 /dev/urandom | base64 > "$password"
    keytool -genkeypair -keystore "$key" -storetype PKCS12 -storepass:file "$password" \
      -alias guangyu -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Guangyu Gallery'
  )
fi
if [[ ! -f "$key" || ! -f "$password" ]]; then
  echo "Incomplete signing identity. Restore both files under $signing." >&2
  exit 1
fi
"$TOOLS/apksigner" sign --ks "$key" --ks-pass "file:$password" --ks-key-alias guangyu \
  --v4-signing-enabled false --out "$work/Guangyu.apk" "$work/aligned.apk"
"$TOOLS/zipalign" -c 4 "$work/Guangyu.apk"
"$TOOLS/apksigner" verify --verbose --print-certs "$work/Guangyu.apk"
"$TOOLS/aapt2" dump badging "$work/Guangyu.apk" | grep -E '^(package|minSdkVersion|targetSdkVersion|application-label|launchable-activity):'
"$TOOLS/aapt2" dump permissions "$work/Guangyu.apk" > "$work/permissions"
if ! diff -u <(printf "uses-permission: name='android.permission.%s'\n" ACCESS_NETWORK_STATE INTERNET) \
    <(grep 'uses-permission' "$work/permissions" | LC_ALL=C sort); then
  cat "$work/permissions" >&2
  echo 'Expected only network and network-state permissions.' >&2
  exit 1
fi
unzip -tqq "$work/Guangyu.apk"
jar tf "$work/Guangyu.apk" | grep '^assets/' | sort > "$work/included"
(cd "$web" && find . -type f -not -path '*/.*' -printf 'assets/%P\n' | sort) > "$work/expected"
diff -u "$work/expected" "$work/included"
mv "$work/Guangyu.apk" dist/Guangyu.apk
sha256sum dist/Guangyu.apk
