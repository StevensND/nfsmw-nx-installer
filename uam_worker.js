// One uam (wasm/uam.mjs, the console's shader compiler) on a Web Worker; worker.js runs several (lib/pool.js).
// Answers { id, dksh } or { id, error } to { id, stage, text }.
import createUamModule from './wasm/uam.mjs';
import { loadUam } from './lib/uam.js';

const uam = await loadUam(createUamModule, { print: () => {}, printErr: () => {} });
self.onmessage = ({ data: { id, stage, text } }) => {
  let reply;
  try {
    reply = uam.compile(stage, text);
  } catch (error) {
    reply = { error: error.message || String(error) };
  }
  postMessage({ id, ...reply }, reply.dksh ? [reply.dksh.buffer] : []);
};
postMessage({ ready: true });
