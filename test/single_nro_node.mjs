// Since 2.0.0 (one NRO, the shaders made from the disc): builds both packages from an extracted game folder with the page's code.
// The update goes to a file; the whole package is only counted (its size must be the one announced, with no PAD files).
// Usage: node single_nro_node.mjs <extracted game folder> <output update zip>
import fs from 'node:fs';
import path from 'node:path';
import createLzxModule from '../wasm/lzx.mjs';
import { createPackage, identifyGame, lzxStep } from '../lib/installer.js';
import { makeCompiler, makeTools } from './node_tools.mjs';

const [game, output] = process.argv.slice(2);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const files = [];
const walk = (dir, prefix) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, rel);
    else files.push({ path: rel, size: stat.size, read: async (o, n) => {
      const fd = fs.openSync(full, 'r'); const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, o); fs.closeSync(fd);
      return new Uint8Array(b.buffer, b.byteOffset, n);
    } });
  }
};
walk(game, '');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'release/manifest.json'), 'utf8'));
const lzx = await createLzxModule({ print: () => {}, printErr: () => {} });
const { build } = await identifyGame(files, manifest, { decompressLzx: lzxStep(lzx) });
if (!build) throw new Error('this game has no build in the list');
const release = { manifest, nro: new Uint8Array(fs.readFileSync(path.join(root, 'release', build.nro))),
  toml: new Uint8Array(fs.readFileSync(path.join(root, 'release/nfsmw.toml'))),
  variants: fs.readFileSync(path.join(root, 'release/variants.txt'), 'utf8') };
for (const update of [true, false]) {
  let bytes = 0, announced = 0;
  const copied = [];
  const out = update ? fs.openSync(output, 'w') : null;
  const sink = { write: async (b) => { bytes += b.length; if (out !== null) fs.writeSync(out, b); }, close: async () => {} };
  const start = Date.now();
  const result = await createPackage(files, release, { lzx, shaderTools: () => makeTools(), switchCompiler: () => makeCompiler() }, sink, (t) => copied.push(t), () => {}, (s) => (announced = s), { update });
  if (out !== null) fs.closeSync(out);
  console.log(update ? 'update' : 'whole', build.edition, bytes, bytes === announced ? 'size ok' : `WRONG, announced ${announced}`,
    `PAD lines: ${copied.filter((l) => /pad[ab]\d/i.test(l)).length}, lines: ${copied.length}, shaders: ${result.shaders}, ${Math.round((Date.now() - start) / 1000)} s`);
}
process.exit(0);
