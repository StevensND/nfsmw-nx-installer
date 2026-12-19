// The shader tools of the page (worker.js shaderTools) on Node worker threads, for the tests.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { glslMaker, workerPool } from '../lib/pool.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.join(here, '..');

export async function makeTools(threads = 4) {
  const workers = await Promise.all(Array.from({ length: threads }, async () => {
    const w = new Worker(path.join(here, 'glsl_worker_node.mjs'));
    await new Promise((resolve, reject) => { w.once('message', resolve); w.once('error', reject); });
    return { w, post: (m, t) => w.postMessage(m, t), onMessage: (cb) => w.on('message', cb) };
  }));
  const create = (await import(pathToFileURL(path.join(root, 'wasm/renut_hlsl.mjs')).href)).default;
  return {
    translator: await create({ print: () => {}, printErr: () => {} }),
    shaderCommon: new Uint8Array(fs.readFileSync(path.join(root, 'py/shader_common.h'))),
    glsl: glslMaker(workerPool(workers)),
    stop: () => workers.forEach((x) => x.w.terminate()),
  };
}
