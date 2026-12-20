// deko3d_shaders.bin: the game's shaders already compiled for the Switch, so the console does not stop to compile them
// the first time each one is drawn. After renut_nx_ultimate_installer's lib/variants.js and lib/build.js
// (ChanseyIsTheBest, GPL-3.0).
//
// release/variants.txt names the variants the game uses, one per line: "<vs|ps>_<HASH> <id>=<value>,...", the
// specialization constants that differ from the shader's defaults. It has no code: the code is the player's own GLSL
// (lib/game_shaders.js). A variant's text is that GLSL with "#define SPIRV_CROSS_CONSTANT_ID_<id> <value>u" after its
// first line for each constant, and its key in the file is the FNV-1a 64 of the text, as the console computes it. One
// that is not here is compiled by the console, as before.

export function parseVariants(text) {
  return text.split('\n').filter((line) => line.trim()).map((line) => {
    const [name, rest = ''] = line.trim().split(' ');
    return { name, pairs: rest ? rest.split(',').map((p) => p.split('=').map(Number)) : [] };
  });
}

function variantText(glsl, pairs) {
  if (!pairs.length) return glsl;
  const body = glsl.indexOf('\n') + 1;
  const defines = pairs.map(([id, value]) => `#define SPIRV_CROSS_CONSTANT_ID_${id} ${value >>> 0}u\n`).join('');
  return glsl.slice(0, body) + defines + glsl.slice(body);
}

// FNV-1a 64 as two 32-bit halves: the prime is 2^40 + 0x1B3, so h * prime = h * 0x1B3 + (h << 40)
function fnv1a64(bytes) {
  let hi = 0xcbf29ce4;
  let lo = 0x84222325;
  for (let i = 0; i < bytes.length; i++) {
    lo = (lo ^ bytes[i]) >>> 0;
    const p = lo * 0x1b3;  // < 2^41: exact
    hi = (Math.imul(hi, 0x1b3) + Math.floor(p / 4294967296) + (lo << 8)) >>> 0;
    lo = p >>> 0;
  }
  return (BigInt(hi) << 32n) | BigInt(lo);
}

// The compiler's name in the program (kCacheTag): with another one the console makes the file again.
const CACHE_TAG = 'uam110-sw8-bnx7\0';

// "BDKC", version 1, the tag, then records (u64 key, u32 size, code) with the keys in order
function writeCache(cache) {
  const keys = [...cache.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const out = new Uint8Array(keys.reduce((sum, key) => sum + 12 + cache.get(key).length, 24));
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode('BDKC'));
  view.setUint32(4, 1, true);
  out.set(new TextEncoder().encode(CACHE_TAG), 8);
  let at = 24;
  for (const key of keys) {
    const code = cache.get(key);
    view.setBigUint64(at, key, true);
    view.setUint32(at + 8, code.length, true);
    out.set(code, at + 12);
    at += 12 + code.length;
  }
  return out;
}

// Adds the variants of the shaders that an edition has compiled again (lib/game_shaders.js): those of the ones they stand for.
export function withVariantsOf(variants, like) {
  return [...variants, ...[...like].flatMap(([name, names]) => variants.filter((v) => names.includes(v.name))
    .map(({ pairs }) => ({ name, pairs })))];
}

// shaders: [{ name, glsl }]; compile(stage, text) -> Promise<{ dksh } | { error }>, on `parallel` workers.
// Returns { file, done, total }: done < total when some did not compile, which are left for the console.
export async function compileForSwitch(shaders, variants, { compile, parallel }, onVariant = () => {}) {
  const encoder = new TextEncoder();
  const sources = new Map(shaders.map(({ name, glsl }) => [name, glsl]));
  const jobs = new Map();
  for (const { name, pairs } of [...variants, ...shaders.map(({ name }) => ({ name, pairs: [] }))]) {
    const glsl = sources.get(name);
    if (glsl !== undefined) {
      jobs.set(fnv1a64(encoder.encode(variantText(glsl, pairs))), { name, pairs });
    }
  }
  const cache = new Map();
  const queue = [...jobs];
  let next = 0;
  let done = 0;
  const run = async () => {
    while (next < queue.length) {
      const [key, { name, pairs }] = queue[next++];
      const { dksh } = await compile(name.startsWith('ps_') ? 4 : 0, variantText(sources.get(name), pairs));
      if (dksh) cache.set(key, dksh);
      onVariant(++done, queue.length);
    }
  };
  // two jobs for each worker, so none waits for its next one
  await Promise.all(Array.from({ length: parallel * 2 }, run));
  return { file: writeCache(cache), done: cache.size, total: queue.length };
}
