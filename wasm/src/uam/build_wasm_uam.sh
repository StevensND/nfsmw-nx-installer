#!/usr/bin/env bash
# Builds wasm/uam.mjs and uam.wasm: the program's shader compiler (app/thirdparty/uam of NFSMW-NX) with Emscripten.
# After renut_nx_ultimate_installer's script (ChanseyIsTheBest, GPL-3.0). Needs emcmake and em++ (6.0.10), cmake and ninja.
# It has to be the uam of the released program: rebuild it when that one changes.
#   bash wasm/src/uam/build_wasm_uam.sh <nfsmw-nx folder>
set -eu
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
UAM=$(cd "$1" && pwd)/app/thirdparty/uam
OUT=$HERE/../..
BUILD=${BUILD:-$HERE/build}

# wasm32 is little-endian; Mesa's p_config.h knows it only by the CPU (x86, ARM)
emcmake cmake -G Ninja -S "$UAM" -B "$BUILD" -DCMAKE_BUILD_TYPE=Release \
  "-DCMAKE_C_FLAGS=-DPIPE_ARCH_LITTLE_ENDIAN" "-DCMAKE_CXX_FLAGS=-DPIPE_ARCH_LITTLE_ENDIAN"
cmake --build "$BUILD" --target uamlib -j "${JOBS:-4}"

# Mesa's parser and nv50_ir recurse deeply: the same 8 MB of stack as on the Switch
em++ -std=c++17 -O2 -I"$UAM" "$HERE/uam_wasm.cpp" "$BUILD/libuamlib.a" -o "$OUT/uam.mjs" \
  -sEXPORT_ES6=1 -sMODULARIZE=1 -sEXPORT_NAME=createUamModule -sENVIRONMENT=web,worker,node \
  -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB -sSTACK_SIZE=8MB \
  -sEXPORTED_FUNCTIONS=_banjo_uam_init,_banjo_uam_compile,_banjo_uam_log,_banjo_uam_free,_malloc,_free \
  -sEXPORTED_RUNTIME_METHODS=ccall,cwrap,stringToUTF8,lengthBytesUTF8,UTF8ToString,HEAPU8,HEAPU32,getValue
