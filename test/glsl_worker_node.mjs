// One GLSL worker (lib/glsl_job.js) on a Node worker thread; the page's is glsl_worker.js on a Web Worker.
// After renut_nx_ultimate_installer's test/glsl_worker_node.mjs (ChanseyIsTheBest, GPL-3.0).
import fs from 'node:fs';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { glslJob } from '../lib/glsl_job.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = async (f) => import(pathToFileURL(path.join(root, f)).href);
const { loadPyodide } = await load('vendor/pyodide/pyodide.mjs');
const handle = await glslJob({
  createDxc: (await load('wasm/dxc_web.mjs')).default,
  createSpirvCross: (await load('wasm/spirv_cross.mjs')).default,
  loadPyodide,
  pyodideIndex: path.join(root, 'vendor', 'pyodide') + path.sep,
  readPy: async (n) => fs.readFileSync(path.join(root, 'py', n), 'utf8'),
});
parentPort.on('message', (data) => parentPort.postMessage(handle(data)));
parentPort.postMessage({ ready: true });
