#!/usr/bin/env bash
# Optional maintainer build. The signed APK build uses the checked-in engine, offline.
set -euo pipefail
# CImg embeds __DATE__ and __TIME__. Pin them to the first bundled build.
export SOURCE_DATE_EPOCH=1798563754
cd "$(dirname "$0")/.."
src="$PWD/third_party/gmic"
out="$PWD/web/vendor/gmic"
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
tar -xzf "$src/greyc-4.1.1.tar.gz" -C "$dir"
cp "$src/gmic_stdlib_community.h" "$dir/"
cd "$dir"
sha256sum -c "$src/inputs.sha256"
python3 "$src/extract.py"
em++ -std=c++17 -O1 -fwasm-exceptions -Dcimg_OS=0 -Dcimg_display=0 -Dgmic_noexec -Dgmic_core \
  -include sys/time.h -include unistd.h -c gmic.cpp -o core.o
em++ -std=c++17 -O2 -fwasm-exceptions -I. "$src/creative.cpp" core.o --no-entry \
  -sENVIRONMENT=web,worker -sFILESYSTEM=0 -sDYNAMIC_EXECUTION=0 \
  -sMODULARIZE=1 -sEXPORT_NAME=createGyGmic -sSINGLE_FILE=1 \
  -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=134217728 -sSTACK_SIZE=2097152 \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_creative -o engine.js
mkdir -p "$out"
cp engine.js "$out/engine.js"
