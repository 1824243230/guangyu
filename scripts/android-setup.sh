#!/usr/bin/env bash
# Offline builds need only the JDK and two Android SDK packages below.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $(uname -sm) != 'Linux x86_64' ]]; then
  echo 'Use a Linux x86_64 build host, or provide your own JDK 17 and Android SDK 36.' >&2
  exit 1
fi

mkdir -p .toolchain/downloads .toolchain/sdk/{platforms,build-tools}
cd .toolchain
if [[ ! -e .gitignore ]]; then printf '*\n' > .gitignore; fi
fetch() {
  local url="$1" sha256="$2" archive="downloads/${1##*/}"
  if ! echo "$sha256  $archive" | sha256sum --check --status 2>/dev/null; then
    curl --fail --location --retry 3 --connect-timeout 20 --output "$archive.part" "$url"
    echo "$sha256  $archive.part" | sha256sum --check
    mv "$archive.part" "$archive"
  fi
}

jdk=amazon-corretto-17.0.21.1.2-linux-x64.tar.gz
sdk=https://dl.google.com/android/repository
if [[ ! -x jdk/bin/javac ]]; then
  fetch "https://corretto.aws/downloads/resources/17.0.21.1.2/$jdk" \
    d8a350b5988f58e6186ddc1db584af170e9d56862816d4a578e9570d85307e2c
  mkdir -p jdk
  tar -xzf "downloads/$jdk" --strip-components=1 -C jdk
fi
if [[ ! -e sdk/platforms/android-36/android.jar ]]; then
  fetch "$sdk/platform-36_r02.zip" 37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e
  unzip -qo downloads/platform-36_r02.zip -d sdk/platforms
fi
if [[ ! -x sdk/build-tools/36.0.0/aapt2 ]]; then
  fetch "$sdk/build-tools_r36_linux.zip" 5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b
  unzip -qo downloads/build-tools_r36_linux.zip -d sdk/build-tools
  mv sdk/build-tools/{android-16,36.0.0}
fi
jdk/bin/javac -version
sdk/build-tools/36.0.0/aapt2 version
