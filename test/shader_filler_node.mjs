// Any disc: every shader with random filler in its two unused words must get the Spanish disc's key back, and the
// translator must write the same program whatever the filler is. Usage: node shader_filler_node.mjs <folder of containers>
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import createTranslator from '../wasm/renut_hlsl.mjs';
import { sameOnEveryDisc } from '../lib/shader_aliases.js';

const folder = process.argv[2];
const all = fs.readdirSync(folder).filter((n) => n.endsWith('.bin')).map((n) => new Uint8Array(fs.readFileSync(path.join(folder, n))))
  .filter((b) => b[0] === 0x10 && b[1] === 0x2a && b[2] === 0x0e);
const known = new Set(all.map((b) => Buffer.from(b).toString('hex')));
const fill = (bytes) => {
  const out = bytes.slice(), view = new DataView(out.buffer);
  for (const at of [view.getUint32(12), view.getUint32(20)]) if (at && at + 24 <= view.getUint32(4)) view.setUint32(at + 20, randomInt(2 ** 32));
  return out;
};
let tried = 0, lost = 0;
for (let round = 0; round < 50; round++) for (const b of all) {
  tried++;
  if (!known.has(Buffer.from(sameOnEveryDisc(fill(b))).toString('hex'))) lost++;
}
console.log(`random filler: ${tried} shaders tried, ${lost} not recognised`);

const translate = async (list) => {
  const tr = await createTranslator({ noInitialRun: true, print: () => {}, printErr: () => {} });
  tr.FS.writeFile('/shader_common.h', new Uint8Array(fs.readFileSync(new URL('../py/shader_common.h', import.meta.url))));
  tr.FS.mkdir('/in');
  const texts = [];
  list.forEach((b, i) => tr.FS.writeFile(`/in/${i}.bin`, b));
  tr.callMain(['/in', '/out', '/shader_common.h']);
  for (const n of tr.FS.readdir('/out').filter((f) => f.endsWith('.hlsl'))) {
    const key = n.slice(3, 19);
    texts.push(tr.FS.readFile(`/out/${n}`, { encoding: 'utf8' }).replace(new RegExp(key, 'gi'), 'KEY'));
  }
  return texts.sort();
};
// one copy of each program, so that both lists have the same length
const one = [...new Map(all.map((b) => { const z = fill(b), v = new DataView(z.buffer); for (const at of [v.getUint32(12), v.getUint32(20)]) if (at) v.setUint32(at + 20, 0); return [Buffer.from(z).toString('hex'), b]; })).values()];
const a = await translate(one), b = await translate(one.map(fill));
console.log(`translated: ${a.length} and ${b.length} of ${one.length}; different programs: ${a.filter((t, i) => t !== b[i]).length}`);
