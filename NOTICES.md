# Third-party notices

| Component | Where | License |
|---|---|---|
| [DirectXShaderCompiler](https://github.com/microsoft/DirectXShaderCompiler) v2025.1, unmodified, with its bundled SPIRV-Tools and SPIRV-Headers | `wasm/dxc_web.*` | University of Illinois/NCSA Open Source License (LLVM); SPIRV-Tools: Apache-2.0; SPIRV-Headers: MIT |
| [XenosRecomp](https://github.com/hedge-dev/XenosRecomp) by hedge-dev and contributors, with the changes of NFSMW-NX | `wasm/hlsl.*`, `shader_common.h` | MIT |
| [libmspack](https://www.cabextract.org.uk/libmspack/) by Stuart Caie (LZX decoder) | `wasm/lzx.*` | LGPL-2.1 |
| [fmt](https://github.com/fmtlib/fmt) | `wasm/hlsl.*` | MIT |
| [xxHash](https://github.com/Cyan4973/xxHash) by Yann Collet | `wasm/hlsl.*`, `wasm/pack.*` | BSD-2-Clause |
| Shader library code of [NFSMW-NX](https://github.com/StevensND/nfsmw-nx) | `wasm/pack.*` | GPL-3.0 |
| [renut_nx_ultimate_installer](https://github.com/ChanseyIsTheBest/renut_nx_ultimate_installer) by ChanseyIsTheBest: the shader chain, with the changes of NFSMW-NX | `lib/chain.js`, `lib/glsl_job.js`, `lib/glsl_package.js`, `lib/game_shaders.js`, `lib/pool.js`, `lib/py.js`, `lib/uam.js`, `lib/variants.js`, `glsl_worker.js`, `uam_worker.js`, `wasm/src/` | GPL-3.0 |
| Shader tools of [Renut NX Ultimate Base](https://github.com/ChanseyIsTheBest/renut_nx_ultimate_base) by ChanseyIsTheBest, with the changes of NFSMW-NX | `py/` | GPL-3.0 (`py/shader_common.h`: MIT, from XenosRecomp) |
| [XenosRecomp](https://github.com/hedge-dev/XenosRecomp) as changed by reNut, Renut NX Ultimate Base and NFSMW-NX, with fmt and xxHash | `wasm/renut_hlsl.*` | MIT (fmt: MIT; xxHash: BSD-2-Clause) |
| [SPIRV-Cross](https://github.com/KhronosGroup/SPIRV-Cross) by The Khronos Group and contributors, unmodified | `wasm/spirv_cross.*` | Apache-2.0 |
| [uam](https://github.com/devkitPro/uam) 1.1.0 by fincs (with Mesa's GLSL compiler and nouveau's code generator), with the changes of Renut NX Ultimate Base, as in NFSMW-NX | `wasm/uam.*` | zlib; Mesa: MIT |
| [Pyodide](https://github.com/pyodide/pyodide) 0.27.7 (CPython 3.12 and its standard library) | `vendor/pyodide/` | MPL-2.0 (CPython: PSF-2.0) |
| [megajs](https://github.com/qgustavor/mega) 1.3.10 by Gustavo Rodrigues and contributors, unmodified | `vendor/megajs/` | MIT (`vendor/megajs/LICENSE`) |
| [NumPy](https://numpy.org) 2.0.2, as built by Pyodide | `vendor/pyodide/numpy-*.whl` | BSD-3-Clause |
| Runtime of [Emscripten](https://emscripten.org) | `wasm/*.mjs`, `wasm/*.wasm` | MIT |
| LSFG shader preparer of [blacklight_reswitch](https://github.com/lemasterxar5/blacklight_reswitch) and [celosia-nx](https://github.com/lemasterxar5/celosia-nx) by lemasterxar5, as in renut_nx_ultimate_installer (only comments changed): [lsfg-deko3d](https://github.com/PalindromicBreadLoaf), SPIRV-Cross and devkitPro [uam](https://github.com/devkitPro/uam) 1.1.0. It reads the player's own `Lossless.dll` in the browser; that file and its shaders are not in this repository | `lib/lsfg.js`, `wasm/lsfgprep-bundle.js` | GPL-3.0 (lsfg-deko3d: GPL-3.0-or-later; SPIRV-Cross: Apache-2.0; uam: zlib; Mesa: MIT) |
| Most Wasted font by Magique Fonts (Koczman Balint) | `fonts/MostWasted.ttf` | Free for personal and commercial use, not for sale (`fonts/MostWasted-LICENSE.txt`) |

libmspack is covered by the GNU Lesser General Public License 2.1. `wasm/lzx.wasm` is built from the unmodified
libmspack sources (`lzxd.c` and `system.c`, at the commit pinned by ReXGlue SDK v0.10.0) and `shaders/nfsmw_lzx.cpp` of
the NFSMW-NX repository, with `shaders/wasm/build_wasm_tools.bat`; with those sources it can be rebuilt and replaced
by a modified version.

The licenses of the software inside the package (the NRO and its libraries) are in `release/LICENSES.txt`, and the
source code with its license is at https://github.com/StevensND/nfsmw-nx.
