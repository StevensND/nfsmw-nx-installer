// Every edition gets a whole package, and a copy without one shader gets none.
// Usage: node editions_node.mjs [--make] <folder of containers of one disc> [...]   (test/dump_containers.mjs makes them)
import fs from 'node:fs';
import path from 'node:path';
import { compareWithGame, sameOnEveryDisc } from '../lib/shader_aliases.js';
import { makeShaderPackage } from '../lib/game_shaders.js';
import { compileForSwitch, parseVariants, withVariantsOf } from '../lib/variants.js';
import { makeCompiler, makeTools, root } from './node_tools.mjs';

const folders = process.argv.slice(2).filter((a) => a !== '--make');
let bad = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };
for (const folder of folders) {
  const name = path.basename(path.dirname(folder));
  const containers = fs.readdirSync(folder).filter((f) => f.endsWith('.bin'))
    .map((f) => ({ bytes: new Uint8Array(fs.readFileSync(path.join(folder, f))) }));
  const all = containers.map((c) => sameOnEveryDisc(c.bytes));
  const whole = compareWithGame(all);
  check(whole.lost === 0, `${name}: ${whole.total - whole.lost} of ${whole.total}, ${whole.others.length} compiled again`);
  // without one shader (all its copies), or with it wiped
  const code = (b) => Buffer.from(b.subarray(new DataView(b.buffer, b.byteOffset).getUint32(4))).toString('latin1') + b.length;
  const kinds = [...new Set(all.map(code))];
  const noticed = kinds.filter((k) => compareWithGame(all.filter((b) => code(b) !== k)).lost > 0).length;
  check(noticed === kinds.length, `${name}: without any one shader it is noticed (${noticed} of ${kinds.length})`);
  if (!process.argv.includes('--make')) continue;
  const tools = await makeTools(3), compiler = await makeCompiler(3);
  try {
    const made = await makeShaderPackage(containers, tools);
    const ready = await compileForSwitch(made.shaders,
      withVariantsOf(parseVariants(fs.readFileSync(path.join(root, 'release/variants.txt'), 'utf8')), made.like), compiler);
    check(ready.done === ready.total && ready.total >= 1763, `${name}: ${made.shaders.length} shaders, ${ready.done} of ${ready.total} ready for the Switch`);
    let refused = '';
    const gone = code(all[0]);
    await makeShaderPackage(containers.filter((c) => code(sameOnEveryDisc(c.bytes)) !== gone), tools).catch((e) => { refused = e.message; });
    check(/105/.test(refused), `${name}: without one, no package: ${refused.slice(0, 60)}`);
  } finally {
    tools.stop();
    compiler.stop();
  }
}
process.exit(bad ? 1 : 0);
