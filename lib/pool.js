// banjo-nx-installer: jobs on several workers (Pyodide, DXC and uam are single threaded: one instance per worker).
// workers: objects with post(message, transfer) and onMessage(callback), over Web Workers (the page) or
// worker_threads (the Node tests). A worker answers { id, ... } to { id, ... } (glsl_worker.js, uam_worker.js).
export function workerPool(workers) {
  const pending = new Map();
  const load = workers.map(() => 0);
  let nextId = 0;
  workers.forEach((w, i) => w.onMessage((reply) => {
    if (reply.id === undefined) return;  // the worker's "ready"
    load[i]--;
    const resolve = pending.get(reply.id);
    pending.delete(reply.id);
    resolve(reply);
  }));
  return {
    size: workers.length,
    // ssasr-nx-installer (2026-12-02): one message to every worker (a setting each keeps: uam_worker.js's dictionary),
    // resolved when all have answered
    broadcast(message) {
      return Promise.all(workers.map((w, i) => {
        load[i]++;
        const id = nextId++;
        return new Promise((resolve) => {
          pending.set(id, resolve);
          w.post({ ...message, id });
        });
      }));
    },
    run(message, transfer = []) {
      let best = 0;
      for (let i = 1; i < load.length; ++i) if (load[i] < load[best]) best = i;
      load[best]++;
      const id = nextId++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        workers[best].post({ ...message, id }, transfer);
      });
    },
  };
}

// uam_worker.js's jobs: compile(stage, text) -> { dksh } or { error }
export const uamCompile = (pool) => {
  const compile = (stage, text) => pool.run({ stage, text })
    .then((r) => (r.error !== undefined ? { error: r.error } : { dksh: r.dksh }));
  // ssasr-nx-installer (2026-12-02; the user: "Add dictionary-compressed shader caches"): every worker given the
  // variants' zstd dictionary (release/deko3d_shaders.dict) and level; from then on each DKSH comes back as one zstd
  // frame against it (or raw where the frame would not be smaller), for a version 2 cache (lib/variants.js writeCache)
  compile.setPack = (dict, level) => pool.broadcast({ pack: { dict, level } }).then((replies) => {
    const bad = replies.find((r) => r.error !== undefined);
    if (bad) throw new Error(`the variants' dictionary was refused: ${bad.error}`);
  });
  return compile;
};

// glsl_worker.js's jobs: glsl(name, hlsl) -> UTF-8 GLSL, or throws
export const glslMaker = (pool) => (name, hlsl) => pool.run({ name, hlsl }).then((r) => {
  if (r.error !== undefined) throw new Error(r.error);
  return r.glsl;
});
