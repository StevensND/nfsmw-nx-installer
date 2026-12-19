// The keys of the folders an account shares. MEGA's own programs keep them in the account's "^!keys" attribute and the
// list of files no longer brings them, so vendor/megajs does not know them: without its key a shared folder cannot get
// songs that its link shows, and a new link would take the place of the player's.
// The attribute: 20, 0, a 12-byte IV and AES-128-GCM under HKDF-SHA256 (info: 1) of the account's key. Inside, records of
// a type (1 byte), a length (3 bytes) and their data. Type 48: per folder, its id (6 bytes), its key (16) and flags (1).
const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const id = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function openKeys(master, text) {
  const data = bytes(text);
  if (data[0] !== 20) throw new Error('keys: format');
  const from = await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveKey']);
  const how = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new Uint8Array([1]) };
  const key = await crypto.subtle.deriveKey(how, from, { name: 'AES-GCM', length: 128 }, false, ['decrypt']);
  const iv = data.subarray(2, 14);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data.subarray(14)));
  const keys = {};
  for (let i = 0; i + 4 <= plain.length;) {
    const size = (plain[i + 1] << 16) | (plain[i + 2] << 8) | plain[i + 3];
    const record = plain.subarray(i + 4, i + 4 + size);
    if (plain[i] === 48) {
      for (let j = 0; j + 23 <= record.length; j += 23) keys[id(record.subarray(j, j + 6))] = id(record.subarray(j + 6, j + 22));
    }
    i += 4 + size;
  }
  return keys;
}
