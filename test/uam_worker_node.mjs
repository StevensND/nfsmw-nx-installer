// uam_worker.js on a Node worker thread, for test/node_tools.mjs.
import { parentPort } from 'node:worker_threads';
import createUamModule from '../wasm/uam.mjs';
import { loadUam } from '../lib/uam.js';

const uam = await loadUam(createUamModule, { print: () => {}, printErr: () => {} });
parentPort.on('message', ({ id, stage, text }) => parentPort.postMessage({ id, ...uam.compile(stage, text) }));
parentPort.postMessage({ ready: true });
