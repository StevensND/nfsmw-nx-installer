// lib/folder.js over a made-up MEGA: the account's list lacks songs that the folder's link shows. node test/folder_node.mjs
import assert from 'node:assert';
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { File, Storage } from '../vendor/megajs/megajs.mjs';
import { folderLink } from '../lib/link.js';
import { fillFromLink, unreadable } from '../lib/folder.js';
import { catchUp, keepPoint } from '../lib/mega_changes.js';
import { openKeys } from '../lib/mega_keys.js';

const b64 = (b) => b.toString('base64url');
const ecb = (k, d) => { const c = createCipheriv('aes-128-ecb', k, null).setAutoPadding(false); return Buffer.concat([c.update(d), c.final()]); };
const account = randomBytes(16), share = randomBytes(16);
const attributes = (key, name) => {
  const k = key.length === 16 ? key : Buffer.from(key.subarray(0, 16).map((v, i) => v ^ key[16 + i]));
  const text = Buffer.from('MEGA' + JSON.stringify({ n: name }));
  const c = createCipheriv('aes-128-cbc', k, Buffer.alloc(16)).setAutoPadding(false);
  return b64(Buffer.concat([c.update(Buffer.concat([text, Buffer.alloc((16 - text.length % 16) % 16)])), c.final()]));
};
const make = (h, p, t, name) => { const key = randomBytes(t ? 16 : 32); return { h, p, t, key, u: 'me', s: t ? undefined : 5, ts: 1, a: attributes(key, name) }; };
const folderNode = make('FOLDER01', 'ROOTROOT', 1, 'NFSMW Music');
const song = (h, name, p = 'FOLDER01') => make(h, p, 0, name);
const good = song('SONGGOOD', 'good.mp3'), odd = song('SONGODDK', 'odd key.mp3'), early = song('SONGERLY', 'early.mp3');
const binned = song('SONGBINN', 'binned.mp3', 'TRASHBIN'), gone = song('SONGGONE', 'gone.mp3'), strange = song('SONGSTRG', 'strange.mp3');
const mine = (n) => ({ ...n, key: undefined, k: `me:${b64(ecb(account, n.key))}` });
const unread = (n) => ({ ...n, key: undefined, k: `me:${b64(randomBytes(32))}` });  // a key that opens nothing
const linked = (n) => ({ ...n, key: undefined, p: n === folderNode ? 'x' : 'FOLDER01', k: `FOLDER01:${b64(ecb(share, n.key))}` });
const root = (h, t) => ({ h, t, u: 'me', a: '', k: '', p: '' });
const hh = Buffer.from('FOLDER01FOLDER01');
let deleted = null;
const answer = (q, url) => {
  if (q.a === 'f' && /[?&]n=PUBLIC01/.test(url)) return { f: [folderNode, good, odd, early, binned, gone].map(linked) };
  if (q.a === 'f') {
    return { f: [root('ROOTROOT', 2), root('TRASHBIN', 4), mine(early), mine(folderNode), mine(good), unread(odd), unread(strange), mine(binned)],
      ok: [{ h: 'FOLDER01', ha: b64(ecb(account, hh)), k: b64(ecb(account, share)) }], ph: [{ h: 'FOLDER01', ph: 'PUBLIC01' }] };
  }
  if (q.a === 'l') return 'PUBLIC01';
  if (q.a === 'm') { deleted = q; return 0; }
  throw Error(q.a);
};
globalThis.fetch = async (url, o) => Response.json(JSON.parse(o.body).map((q) => answer(q, String(url))));
const storage = Storage.fromJSON({ key: b64(account), sid: 'x'.repeat(58), user: 'me', name: 'me', options: { keepalive: false } });
storage.api.fetch = globalThis.fetch;
await storage.reload(true);
const folder = storage.root.children.find((f) => f.name === 'NFSMW Music');
const names = () => folder.children.filter((f) => f.name).map((f) => f.name).sort();
assert.deepEqual(names(), ['good.mp3']);  // what the page showed
const link = folderLink(await folder.shareFolder({}));
await fillFromLink(File, storage, folder, link);
assert.deepEqual(names(), ['early.mp3', 'good.mp3', 'odd key.mp3']);  // neither the deleted one nor the one gone
assert.equal(unreadable(folder), 1);
await fillFromLink(File, storage, folder, link);
assert.equal(names().length, 3);  // twice is the same
await folder.children.find((f) => f.name === 'odd key.mp3').delete();
assert.deepEqual([deleted.n, deleted.t], ['SONGODDK', 'TRASHBIN']);

// An old list and what happened since: two files added, one deleted, one moved out, and a change of a name.
const added = song('SONGADD1', 'added.mp3'), ini = song('SONGADD2', 'canciones.ini');
const rounds = [
  { a: [{ a: 'ua' }, { a: 't', t: { f: [mine(added)] } }, { a: 'fa', n: 'SONGADD1' }, { a: 't', t: { f: [mine(ini)] } }], sn: 'B' },
  { a: [{ a: 'd', n: 'SONGGOOD' }, { a: 't', t: { f: [{ ...mine(good), p: 'TRASHBIN' }] } }, { a: 'd', n: 'NOTHERE0' }, { a: 'ph', h: 'FOLDER01', ph: 'PUBLIC01', d: 1 }, { a: 'd', n: 'SONGERLY' },
    { a: 'u', n: 'SONGADD1', ts: 2, at: attributes(added.key, 'renamed.mp3') }], sn: 'C' },
  { w: 'https://wait.test', sn: 'C' },
];
const asked = [];
const late = keepPoint(Storage.fromJSON({ key: b64(account), sid: 'x'.repeat(58), user: 'me', name: 'me', options: { keepalive: false } }));
late.api.fetch = async (url, o) => Response.json(JSON.parse(o.body).map((q) => ({ ...answer(q, String(url)), sn: 'A' })));
await late.reload(true);
await catchUp(late, async (url) => { asked.push(new URL(url).searchParams.get('sn')); return Response.json(rounds[asked.length - 1]); });
assert.deepEqual(asked, ['A', 'B', 'C']);
const lateFolder = late.root.children.find((f) => f.name === 'NFSMW Music');
assert.deepEqual(lateFolder.children.map((f) => f.name).filter(Boolean).sort(), ['canciones.ini', 'renamed.mp3']);
assert.equal(late.files.SONGGOOD.parent, late.trash);
assert.equal(late.files.SONGERLY, undefined);
assert.equal(lateFolder.shared, false);

// The shared folders' keys, from the account's attribute.
const record = Buffer.concat([Buffer.from([1, 0, 0, 2, 9, 9]), Buffer.from([48, 0, 0, 23]), Buffer.from('FOLDER01', 'base64url'), share, Buffer.from([1])]);
const gcm = createCipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', account, '', Buffer.from([1]), 16)), Buffer.alloc(12, 7));
const sealed = Buffer.concat([Buffer.from([20, 0]), Buffer.alloc(12, 7), gcm.update(record), gcm.final(), gcm.getAuthTag()]);
assert.deepEqual(await openKeys(account, b64(sealed)), { FOLDER01: b64(share) });
console.log('folder: ok');
process.exit(0);
