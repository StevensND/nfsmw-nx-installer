// deko3d_glsl.bin: the game's shaders for NFSMW-NX's deko3d renderer, made from the player's own files. The NRO has none.
// After renut_nx_ultimate_installer's lib/build.js (ChanseyIsTheBest, GPL-3.0), with NFSMW-NX's own translator and tools:
//   1. the containers found in the disc's files (lib/containers.js);
//   2. wasm/renut_hlsl: the microcode of each one to HLSL, and the numbers of the NRO's shader table;
//   3. lib/glsl_job.js, on several workers: the tools of py/, DXC and SPIRV-Cross, to the GLSL the console compiles;
//   4. lib/glsl_package.js: the file.
import { parseNumbers, writeInstalledPackage } from './glsl_package.js';
import { COPIES, compareWithGame, sameOnEveryDisc } from './shader_aliases.js';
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

// A disc does not have all the copies the Spanish one has of some shaders (lib/shader_aliases.js): they are the same code,
// so every package gets them all, and the game finds each shader whatever disc its files are from.
function withEveryCopy(shaders) {
  const byName = new Map(shaders.map((s) => [s.name, s]));
  const groups = new Map();
  for (const [copy, first] of COPIES) groups.set(first, [...(groups.get(first) || [first]), copy]);
  for (const names of groups.values()) {
    const source = names.map((n) => byName.get(n)).find(Boolean);
    for (const name of source ? names : []) {
      if (!byName.has(name)) {
        byName.set(name, { ...source, name, numbers: { ...source.numbers, hash: BigInt(`0x${name.slice(3)}`) } });
      }
    }
  }
  return [...byName.values()];
}

// containers: [{ bytes }]; translator: the renut_hlsl module; shaderCommon: py/shader_common.h (bytes);
// glsl(name, hlsl) -> Promise<UTF-8 GLSL>; onShader(done, total). Returns { file, shaders: [{ name, glsl, numbers }],
// like: Map(name -> the names of the list it stands for) }.
//
// Every shader of the disc goes in the package, also one that no disc we know has: the game looks each one up by the
// hash of what it reads from that same disc. But a package never lacks one: with a shader less than the game has (a
// damaged copy), or one that cannot be made, there is no package, because what it draws would be missing in the game.
export async function makeShaderPackage(containers, { translator: tr, shaderCommon, glsl }, onShader = () => {}) {
  const inputs = await distinct(containers);
  const { total, lost, others } = compareWithGame(inputs);
  if (lost) throw new Error(t('missingShaders', { found: total - lost, total }));
  tr.FS.writeFile('/shader_common.h', shaderCommon);
  tr.FS.mkdir('/in');
  inputs.forEach((bytes, i) => tr.FS.writeFile(`/in/${i}.bin`, bytes));
  tr.callMain(['/in', '/out', '/shader_common.h']);
  // the ones that are not in the list, one by one: the translator is what names them
  const like = new Map();
  others.forEach((other, i) => {
    tr.FS.mkdir(`/other${i}`);
    tr.FS.writeFile(`/other${i}/0.bin`, other.bytes);
    tr.callMain([`/other${i}`, `/otherout${i}`, '/shader_common.h']);
    for (const f of tr.FS.readdir(`/otherout${i}`)) if (f.endsWith('.hlsl')) like.set(f.slice(0, -5), other.like);
  });
  const names = tr.FS.readdir('/out').filter((f) => f.endsWith('.hlsl')).map((f) => f.slice(0, -5)).sort();
  // what only looks like a shader and is not in the list may be left out
  if (names.length < inputs.length - (others.length - like.size)) {
    throw new Error(`shader translator: ${names.length} of ${inputs.length}`);
  }
  let done = 0;
  const decoder = new TextDecoder();
  const made = await Promise.all(names.map(async (name) => {
    const hlsl = tr.FS.readFile(`/out/${name}.hlsl`, { encoding: 'utf8' });
    const numbers = parseNumbers(tr.FS.readFile(`/out/${name}.txt`, { encoding: 'utf8' }));
    const text = await glsl(name, hlsl).then((b) => decoder.decode(b), (error) => {
      if (!like.has(name)) throw error;
      return null;
    });
    onShader(++done, names.length);
    return { name, glsl: text, numbers };
  }));
  const good = made.filter((s) => s.glsl !== null);
  const still = compareWithGame(inputs.filter((b) => !others.some((o) => o.bytes === b)));
  const missing = still.lost - good.filter((s) => like.get(s.name)?.length).length;
  if (missing > 0) throw new Error(t('missingShaders', { found: total - missing, total }));
  const shaders = withEveryCopy(good);
  return { file: writeInstalledPackage(shaders), shaders, like };
}
