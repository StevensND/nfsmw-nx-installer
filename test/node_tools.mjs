// The shader tools of the page (worker.js shaderTools) on Node worker threads, for the tests.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { glslMaker, uamCompile, workerPool } from '../lib/pool.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.join(here, '..');

async function startWorkers(file, threads) {
  return Promise.all(Array.from({ length: threads }, async () => {
    const w = new Worker(path.join(here, file));
    await new Promise((resolve, reject) => { w.once('message', resolve); w.once('error', reject); });
    return { w, post: (m, t) => w.postMessage(m, t), onMessage: (cb) => w.on('message', cb) };
  }));
}

// worker.js's switchCompiler
export async function makeCompiler(threads = 4) {
  const workers = await startWorkers('uam_worker_node.mjs', threads);
  return { compile: uamCompile(workerPool(workers)), parallel: threads, stop: () => workers.forEach((x) => x.w.terminate()) };
}

export async function makeTools(threads = 4) {
  const workers = await startWorkers('glsl_worker_node.mjs', threads);
  const create = (await import(pathToFileURL(path.join(root, 'wasm/renut_hlsl.mjs')).href)).default;
  return {
    translator: await create({ print: () => {}, printErr: () => {} }),
    shaderCommon: new Uint8Array(fs.readFileSync(path.join(root, 'py/shader_common.h'))),
    glsl: glslMaker(workerPool(workers)),
    stop: () => workers.forEach((x) => x.w.terminate()),
  };
}
