#!/usr/bin/env bash
# Builds wasm/renut_hlsl.* (the translator of NFSMW-NX's own tree) and wasm/spirv_cross.* with Emscripten. After
# renut_nx_ultimate_installer's wasm/src/translator/build_wasm_translator.sh (ChanseyIsTheBest, GPL-3.0), with the
# options NFSMW-NX's app/cmake/banjo_renut_gpu.cmake gives the translator.
#   NFSMW_NX      the nfsmw-nx checkout
#   SPIRV_CROSS   SPIRV-Cross's sources
#   EMSDK         an emsdk folder
set -eu
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd); OUT=${OUT:-$(cd "$HERE/.." && pwd)}
export EM_CONFIG="$EMSDK/.emscripten"
for d in "$EMSDK"/python/*/ "$EMSDK"/node/*/; do PATH="$d:$PATH"; done
PATH="$EMSDK/upstream/emscripten:$PATH"
X=$NFSMW_NX/app/thirdparty/reblue-XenosRecomp/XenosRecomp; T=$NFSMW_NX/sdk/thirdparty
FLAGS=(-sEXPORT_ES6=1 -sMODULARIZE=1 -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=4MB
       -sEXPORTED_RUNTIME_METHODS=FS,callMain -sENVIRONMENT=web,worker,node)
case "${1:-all}" in all|hlsl)
em++ -std=c++20 -O2 -I"$X/.." -I"$X" -I"$T/fmt/include" -I"$T/xxHash" -include "$HERE/renut_hlsl_pch.h" \
  -fexceptions -Wno-null-arithmetic -Wno-switch -fms-extensions -DFMT_HEADER_ONLY -DXXH_INLINE_ALL -DRENUT_RECOMP \
  -DRENUT_INTERPOLATOR_COLOR2_5 -DNFSMW_QUAD_LOD -DRENUT_XENOS_XMUL \
  "$HERE/renut_hlsl_frontend.cpp" "$X/shader_recompiler.cpp" -o "$OUT/renut_hlsl.mjs" \
  -sEXPORT_NAME=createRenutHlslModule "${FLAGS[@]}" ;; esac
case "${1:-all}" in all|cross)
S=$SPIRV_CROSS
em++ -std=c++17 -O2 -fexceptions -I"$S" "$S"/main.cpp "$S"/spirv_cfg.cpp "$S"/spirv_cpp.cpp "$S"/spirv_cross.cpp \
  "$S"/spirv_cross_parsed_ir.cpp "$S"/spirv_cross_util.cpp "$S"/spirv_glsl.cpp "$S"/spirv_hlsl.cpp "$S"/spirv_msl.cpp \
  "$S"/spirv_parser.cpp "$S"/spirv_reflect.cpp -o "$OUT/spirv_cross.mjs" -sEXPORT_NAME=createSpirvCrossModule "${FLAGS[@]}" ;; esac
