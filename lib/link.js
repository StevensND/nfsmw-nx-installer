// The link of a MEGA folder, from this page to the player's console (nfsmw_vincular.cpp in the program).
// The console shows a code and holds a one-time P-256 key; the service (music.json) joins the code with the public half.
// Here: ECDH with a key of our own, HKDF-SHA256, AES-256-GCM. The service only ever sees the sealed box.
const encoder = new TextEncoder();
export const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const fromBase64Url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export const cleanCode = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const showCode = (code) => code.length > 3 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;

// https://mega.nz/folder/<id>#<key>, or null. (The older https://mega.nz/#F!<id>!<key> is turned into it.)
export function folderLink(text) {
  const m = /^\s*(?:https:\/\/)?mega(?:\.co)?\.(?:nz|io)\/(?:folder\/([\w-]{8})#|#F!([\w-]{8})!)([\w-]{22})(?:[/?].*)?\s*$/.exec(text);
  return m && `https://mega.nz/folder/${m[1] || m[2]}#${m[3]}`;
}

export async function seal(publicKey, code, link) {
  const theirs = await crypto.subtle.importKey('raw', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ours = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, ours.privateKey, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: encoder.encode(`nfsmw-nx link ${code}`) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(link));
  return { epk: toBase64Url(await crypto.subtle.exportKey('raw', ours.publicKey)), iv: toBase64Url(iv), box: toBase64Url(box) };
}

export class LinkError extends Error {}  // .message: 'no-code', 'used', 'too-many', 'network', 'fingerprint'

export function linkService(url) {
  return async (path, body) => {
    let response;
    try {
      response = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), credentials: 'omit', signal: AbortSignal.timeout(15000) });
    } catch { throw new LinkError('network'); }
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new LinkError(['no-code', 'used', 'too-many'].includes(answer.error) ? answer.error : 'network');
    }
    return answer;
  };
}

// fingerprint: the first 8 bytes of the SHA-256 of the console's key, which the QR code carries: with it, not even the
// service could put a key of its own in between.
export async function sendLink(call, { code, fingerprint }, link, wait = 40000) {
  const publicKey = fromBase64Url((await call('/pub', { code })).pub);
  if (fingerprint) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey)).subarray(0, 8);
    if (toBase64Url(digest) !== fingerprint) throw new LinkError('fingerprint');
  }
  await call('/send', { code, ...await seal(publicKey, code, link) });
  for (const end = Date.now() + wait; Date.now() < end;) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const { state } = await call('/state', { code });
    if (state === 'received') return true;
  }
  return false;  // sent, but the console has not picked it up
}
