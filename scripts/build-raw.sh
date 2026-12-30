#!/usr/bin/env bash
# Optional maintainer build with Emscripten 3.1.74. Android builds use the
# checked-in single-file modules without downloading anything.
set -euo pipefail
cd "$(dirname "$0")/.."
src="$PWD/third_party/raw"
out="$PWD/web/vendor/raw"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export SOURCE_DATE_EPOCH=1798563754
(cd "$src" && sha256sum -c inputs.sha256)
cd "$work"
for archive in "$src"/*.tar.gz; do tar -xzf "$archive"; done
mv LibRaw-* raw
mv jpeg-9f jpg
mv zlib-1.3.1 z
cp jpg/jconfig.txt jpg/jconfig.h
flags=(-O3 -sENVIRONMENT=worker,web -sFILESYSTEM=0 -sMODULARIZE=1 -sSINGLE_FILE=1
  -sDYNAMIC_EXECUTION=0 -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=4194304 --no-entry)
export jobs="${JOBS:-4}"
# Use the source manifests of the pinned libraries. No command-line utilities
# or file-system backends are linked into either module.
(cd jpg && { sed -n '/^LIBSOURCES=/,/jmemmgr\.c$/p' makefile.unix | grep -oE '[a-z0-9]+\.c'; echo jmemnobs.c; } |
  xargs -P "$jobs" -n 5 emcc -w -O3 -c && emar rcs ../jpeg.a ./*.o)
emcc -Ijpg "$src/encode.c" jpeg.a "${flags[@]}" -sEXPORT_NAME=createGyJpeg \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_begin_jpeg,_write_rows,_end_jpeg -o jpeg.js
(cd z && emcc -O3 -w -c adler32.c crc32.c inflate.c inffast.c inftrees.c uncompr.c zutil.c && emar rcs ../z.a ./*.o)
(cd raw && sed -n '/^lib_libraw_a_SOURCES =/,/^$/p' Makefile.am | grep -oE 'src/[a-z0-9_/]+\.cpp' |
  xargs -P "$jobs" -n 3 em++ -std=c++17 -O3 -w -DUSE_ZLIB -DUSE_JPEG -I. -I../z -I../jpg -fwasm-exceptions -c &&
  emar rcs ../libraw.a ./*.o)
em++ -std=c++17 -Iraw -fwasm-exceptions "$src/decoder.cpp" libraw.a jpeg.a z.a \
  "${flags[@]}" -sEXPORT_NAME=createGyRaw -sEXPORTED_FUNCTIONS=_malloc,_decode,_result -o decoder.js
mkdir -p "$out"
cp jpeg.js decoder.js "$out/"
