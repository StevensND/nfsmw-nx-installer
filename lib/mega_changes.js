// MEGA answers the list of an account's files with a copy that can be days old, and gives what happened since apart
// (the "sc" requests, from the copy's "sn" on). vendor/megajs only asks for it when it keeps a connection open, so the
// page listed the old copy: here it is asked for once and applied.
const ROUNDS = 100;

// To be called on a Storage before it has loaded: keeps the copy's "sn" instead of opening the connection.
export function keepPoint(storage) {
  storage.api.keepalive = true;
  storage.api.pull = (sn) => { storage.point = sn; };
  return storage;
}

export async function catchUp(storage, ask = fetch) {
  for (let i = 0; i < ROUNDS && storage.point; ++i) {
    const query = new URLSearchParams({ sn: storage.point, ssl: 1, sid: storage.api.sid });
    const answer = await (await ask(`${storage.api.gateway}sc?${query}`, { method: 'POST' })).json();
    const result = Array.isArray(answer) ? answer[0] : answer;
    if (typeof result === 'number') throw new Error(`changes (${result})`);
    if (result.a) apply(storage, result.a);
    if (!result.sn || result.w) return;  // "w": nothing more yet
    storage.point = result.sn;
  }
}

export function apply(storage, changes) {
  const { files } = storage;
  const moved = {};  // a move is a "d" and then a "t"
  const detach = (file) => {
    const list = file.parent?.children;
    if (list?.includes(file)) list.splice(list.indexOf(file), 1);
    file.parent = undefined;
  };
  for (const change of changes) {
    if (change.a === 'u' && files[change.n]) {
      files[change.n].timestamp = change.ts;
      files[change.n].decryptAttributes(change.at);
    } else if (change.a === 'd' && files[change.n]) {
      moved[change.n] = files[change.n];
      detach(files[change.n]);
      delete files[change.n];
    } else if (change.a === 'ph' && files[change.h]) {  // its link, made or removed
      files[change.h].shared = !change.d;
    } else if (change.a === 't') {
      for (const node of change.t?.f || []) {
        const old = files[node.h] || moved[node.h];
        if (!old) {
          storage._importFile(node);
          continue;
        }
        detach(old);
        files[node.h] = old;
        const parent = files[node.p];
        if (parent) {
          parent.children.push(old);
          old.parent = parent;
        }
      }
    }
  }
}
