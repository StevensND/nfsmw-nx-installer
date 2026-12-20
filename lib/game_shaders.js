// deko3d_glsl.bin: the game's shaders for NFSMW-NX's deko3d renderer, made from the player's own files. The NRO has none.
// After renut_nx_ultimate_installer's lib/build.js (ChanseyIsTheBest, GPL-3.0), with NFSMW-NX's own translator and tools:
//   1. the containers found in the disc's files (lib/containers.js);
//   2. wasm/renut_hlsl: the microcode of each one to HLSL, and the numbers of the NRO's shader table;
//   3. lib/glsl_job.js, on several workers: the tools of py/, DXC and SPIRV-Cross, to the GLSL the console compiles;
//   4. lib/glsl_package.js: the file.
import { parseNumbers, writeInstalledPackage } from './glsl_package.js';
import { countKnown, sameOnEveryDisc } from './shader_aliases.js';
import { t } from './i18n.js';

async function distinct(containers) {
  const seen = new Map();
  for (const container of containers) {
    const bytes = sameOnEveryDisc(container.bytes);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const key = [...digest].join();
    if (!seen.has(key)) seen.set(key, bytes);
  }
  return [...seen.values()];
}

// containers: [{ bytes }]; translator: the renut_hlsl module; shaderCommon: py/shader_common.h (bytes);
// glsl(name, hlsl) -> Promise<UTF-8 GLSL>; onShader(done, total). Returns { file, shaders: [{ name, glsl, numbers }] }.
export async function makeShaderPackage(containers, { translator: tr, shaderCommon, glsl }, onShader = () => {}) {
  const inputs = await distinct(containers);
  // a damaged copy would make a package without some of them: the game runs, but what they draw is missing
  const known = countKnown(inputs);
  if (known.found < known.total) throw new Error(t('missingShaders', known));
  tr.FS.writeFile('/shader_common.h', shaderCommon);
  tr.FS.mkdir('/in');
  inputs.forEach((bytes, i) => tr.FS.writeFile(`/in/${i}.bin`, bytes));
  tr.callMain(['/in', '/out', '/shader_common.h']);
  const names = tr.FS.readdir('/out').filter((f) => f.endsWith('.hlsl')).map((f) => f.slice(0, -5)).sort();
  if (!names.length || names.length !== inputs.length) {
    throw new Error(`shader translator: ${names.length} of ${inputs.length}`);
  }
  let done = 0;
  const decoder = new TextDecoder();
  const shaders = await Promise.all(names.map(async (name) => {
    const hlsl = tr.FS.readFile(`/out/${name}.hlsl`, { encoding: 'utf8' });
    const numbers = parseNumbers(tr.FS.readFile(`/out/${name}.txt`, { encoding: 'utf8' }));
    const text = decoder.decode(await glsl(name, hlsl));
    onShader(++done, names.length);
    return { name, glsl: text, numbers };
  }));
  return { file: writeInstalledPackage(shaders), shaders };
}
