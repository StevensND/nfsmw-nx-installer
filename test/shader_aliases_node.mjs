// The shaders of another disc come out as the Spanish disc's. Usage: node shader_aliases_node.mjs <Spanish folder> <other folder> [...]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ContainerScanner } from '../lib/containers.js';
import { sameOnEveryDisc } from '../lib/shader_aliases.js';

const read = (folder) => {
  const scan = new ContainerScanner('');
  for (const n of [0, 7, 8, 9]) scan.scanWhole(`ZZDATA${n}.BIN`, fs.readFileSync(path.join(folder, 'NFS', `ZZDATA${n}.BIN`)));
  return scan.found.map((c) => c.bytes);
};
const sha = (b) => createHash('sha256').update(b).digest('hex');
const spanish = read(process.argv[2]);
const known = new Set(spanish.map(sha));
console.log('Spanish disc changed:', spanish.filter((b) => sameOnEveryDisc(b) !== b).length);
for (const folder of process.argv.slice(3)) {
  const all = read(folder), before = new Set(all.map(sha)), after = new Set(all.map((b) => sha(sameOnEveryDisc(b))));
  const out = (s) => [...s].filter((h) => !known.has(h)).length;
  console.log(`${path.basename(folder)}: ${before.size} shaders, ${out(before)} with another key before, ${out(after)} after`);
}
