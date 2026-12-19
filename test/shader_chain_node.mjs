// The page's shader chain against the native one: every container of a folder, compared with the native GLSL.
// Usage: node shader_chain_node.mjs <folder of containers> <native glsl_opt> <output folder>
import fs from 'node:fs';
import path from 'node:path';
import { makeShaderPackage } from '../lib/game_shaders.js';
import { makeTools } from './node_tools.mjs';

const [dump, native, out] = process.argv.slice(2);
const containers = fs.readdirSync(dump).filter((n) => n.endsWith('.bin'))
  .map((n) => ({ bytes: new Uint8Array(fs.readFileSync(path.join(dump, n))) }));
const start = Date.now();
const tools = await makeTools();
const ready = Date.now();
const { file, shaders } = await makeShaderPackage(containers, tools);
const end = Date.now();
tools.stop();
fs.mkdirSync(path.join(out, 'glsl'), { recursive: true });
const differ = [], missing = [];
for (const s of shaders) {
  fs.writeFileSync(path.join(out, 'glsl', `${s.name}.glsl`), s.glsl);
  const n = path.join(native, `${s.name}.glsl`);
  if (!fs.existsSync(n)) missing.push(s.name);
  else if (fs.readFileSync(n, 'utf8') !== s.glsl) differ.push(s.name);
}
fs.writeFileSync(path.join(out, 'deko3d_glsl.bin'), file);
console.log(`${containers.length} containers, ${shaders.length} shaders, tools ${ready - start} ms, shaders ${end - ready} ms, ` +
  `${file.length} bytes; ${shaders.length - differ.length - missing.length} equal to the native ones, ${differ.length} differ, ` +
  `${missing.length} not in the native set`);
if (differ.length) console.log(differ.join(' '));
process.exit(0);
