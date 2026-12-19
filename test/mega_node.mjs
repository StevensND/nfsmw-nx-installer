// vendor/megajs as music.js uses it, over a made-up MEGA: the folder, its link, a song added before and after linking,
// and that the link's key opens both songs' keys. node test/mega_node.mjs
import assert from 'node:assert';
import { createDecipheriv, randomBytes } from 'node:crypto';
import { Storage } from '../vendor/megajs/megajs.mjs';
import { folderLink } from '../lib/link.js';

const key = randomBytes(16).toString('base64url');
const nodes = [{ h: 'ROOTROOT', t: 2, u: 'me', a: '', k: '', p: '' }, { h: 'TRASHBIN', t: 4, u: 'me', a: '', k: '', p: '' }];
const shareKeys = {};  // song -> its key under the folder's
const seen = [];
const answer = (q) => {
  seen.push(q.a);
  if (q.a === 'f') return { f: nodes, ok: [] };
  if (q.a === 'p') {
    const n = { ...q.n[0], h: q.n[0].t ? 'FOLDER01' : `SONG000${nodes.length}`, p: q.t, u: 'me', s: 5, ts: 1 };
    n.k = `me:${n.k}`;
    nodes.push(n);
    if (q.cr) shareKeys[n.h] = q.cr[2][2];
    return { f: [n] };
  }
  if (q.a === 's2') { for (let i = 0; i < q.cr[2].length; i += 3) shareKeys[q.cr[1][q.cr[2][i + 1]]] = q.cr[2][i + 2]; return {}; }
  if (q.a === 'l') return 'PUBLIC01';
  if (q.a === 'u') return { p: 'https://upload.test/x' };
  if (q.a === 'm') return 0;
  throw Error(q.a);
};
const storage = Storage.fromJSON({ key, sid: 'x'.repeat(58), user: 'me', name: 'me', options: { keepalive: false } });
storage.api.fetch = async (url, o) => {
  if (String(url).startsWith('https://upload.test')) return new Response(randomBytes(36));
  return Response.json(JSON.parse(o.body).map(answer));
};
await storage.reload(true);
const folder = await storage.root.mkdir('NFSMW Music');
assert.equal(folder.name, 'NFSMW Music');
const add = (name) => folder.upload({ name, size: 5 }, new Uint8Array([1, 2, 3, 4, 5])).complete;
await add('one.mp3');
const link = folderLink(await folder.shareFolder({}));
assert.match(link, /^https:\/\/mega\.nz\/folder\/PUBLIC01#[\w-]{22}$/);
await add('two.mp3');
assert.deepEqual(folder.children.map((f) => [f.name, f.size]), [['one.mp3', 5], ['two.mp3', 5]]);
const aes = createDecipheriv('aes-128-ecb', Buffer.from(link.split('#')[1], 'base64url'), null).setAutoPadding(false);
for (const song of folder.children) {
  assert.equal(Buffer.compare(aes.update(Buffer.from(shareKeys[song.nodeId], 'base64url')), song.key), 0, song.name);
}
await folder.children[0].delete();
assert.equal(await folder.shareFolder({}).then(folderLink), link);  // the same link again
console.log('mega: ok', seen.join(' '));
