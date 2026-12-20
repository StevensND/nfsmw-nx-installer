// uam, the console's shader compiler (app/thirdparty/uam of NFSMW-NX), for the page's workers: the same source and the
// same code generation flags as the program's, so a shader compiled here is the same bytes as one compiled there.
// From renut_nx_ultimate_installer (ChanseyIsTheBest, GPL-3.0).
//
//   banjo_uam_init(flags)                     once per worker (0: uam's own default)
//   banjo_uam_compile(stage, glsl, &size)     stage 0 vertex, 4 fragment; a malloc'd DKSH or null (banjo_uam_log())
//   banjo_uam_free(p)
#include <emscripten/emscripten.h>

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>

#include "uam_api.h"

namespace {
std::string g_log;
}

extern "C" {

EMSCRIPTEN_KEEPALIVE void banjo_uam_init(unsigned flags) {
  uam::init(true);  // the resident frontend, as the console's compile worker (plume_deko3d.cpp)
  if (flags) uam::setBanjoFlags(flags);
}

EMSCRIPTEN_KEEPALIVE uint8_t* banjo_uam_compile(int stage, const char* glsl, uint32_t* out_size) {
  const uam::Result r = uam::compile(static_cast<uam::Stage>(stage), glsl);
  g_log = r.log;
  *out_size = 0;
  if (!r.ok || r.dksh.empty()) return nullptr;
  uint8_t* out = static_cast<uint8_t*>(std::malloc(r.dksh.size()));
  if (!out) return nullptr;
  std::memcpy(out, r.dksh.data(), r.dksh.size());
  *out_size = uint32_t(r.dksh.size());
  return out;
}

EMSCRIPTEN_KEEPALIVE const char* banjo_uam_log() { return g_log.c_str(); }

EMSCRIPTEN_KEEPALIVE void banjo_uam_free(void* p) { std::free(p); }

}  // extern "C"
