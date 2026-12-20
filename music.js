// The music page: signs in to the player's MEGA, finds or makes the folder, sends its link to the console and adds songs.
// The password goes from here to MEGA alone (vendor/megajs): never to the code's service nor to any other place.
import { t } from './lib/i18n.js';
import { CODE, LinkError, cleanCode, folderLink, linkService, sendLink, showCode } from './lib/link.js';
import { fillFromLink, unreadable } from './lib/folder.js';
import { catchUp, keepPoint } from './lib/mega_changes.js';
import { openKeys } from './lib/mega_keys.js';
import { INI, nameOf, readNames, writeName } from './lib/song_names.js';

const FOLDER = 'NFSMW Music';
const SESSION = 'nfsmw-nx.mega';
const MAX_SONG = 64 * 1024 * 1024;  // the program's limit (nfsmw_musica_mega.cpp)
const $ = (id) => document.getElementById(id);

let storage = null;      // the open MEGA session
let folder = null;
let namesText = '';      // the folder's canciones.ini
let names = new Map();
let fingerprint = '';    // the QR code's
let busy = false;
let message = null;      // { key, values, bad, code }
let askLink = false;     // MEGA refused to make the folder's link: the player makes it on mega.nz and pastes it

// The QR code opens #music=K7Q4ZM.<fingerprint>: read once, then the address is plain #music.
const opened = /^#music=([A-Za-z0-9]{6})(?:\.([\w-]{11}))?$/.exec(location.hash);
if (opened) history.replaceState(null, '', '#music');
export function startMusic() {
  if (opened) {
    $('musicCode').value = showCode(cleanCode(opened[1]));
    fingerprint = opened[2] || '';
  }
  $('musicCode').addEventListener('input', () => {
    const code = cleanCode($('musicCode').value);
    if ($('musicCode').value.length >= code.length) $('musicCode').value = showCode(code);
    fingerprint = '';
    render();
  });
  $('musicLogin').addEventListener('submit', (event) => { event.preventDefault(); run(signIn); });
  $('musicLink').addEventListener('click', () => run(link));
  $('musicPasteForm').addEventListener('submit', (event) => { event.preventDefault(); run(linkPasted); });
  $('musicLogout').addEventListener('click', () => run(signOut));
  $('musicAdd').addEventListener('click', () => $('musicFiles').click());
  $('musicFiles').addEventListener('change', (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    run(() => addSongs(files));
  });
  render();
  if (localStorage.getItem(SESSION)) run(resume);
}

function say(key, values = {}, bad = false, code = '') { message = key && { key, values, bad, code }; render(); }

async function run(action) {
  if (busy) return;
  busy = true;
  render();
  try {
    await action();
  } catch (error) {
    console.error(error);
    const key = reason(error);
    say(key, {}, true, ['musicFailed', 'musicShareFailed'].includes(key) ? cause(error) : '');
  } finally {
    busy = false;
    render();
  }
}

function reason(error) {
  if (error instanceof LinkError) {
    return { 'no-code': 'musicNoCode', used: 'musicNoCode', 'too-many': 'musicTooMany', fingerprint: 'musicNoCode' }[error.message] || 'musicNoService';
  }
  const number = Number(/\((-\d+)\)/.exec(error?.message || '')?.[1]);
  if (number === -9) return folder ? 'musicFailed' : 'musicWrong';
  if (number === -15) return 'musicAgain';
  if (number === -17 || number === -24) return 'musicFull';
  if (number === -16) return 'musicBlocked';
  if (number === -5) return 'musicWrongCode';
  if (error?.known) return error.known;
  return 'musicFailed';
}
const known = (key, from) => Object.assign(new Error(key), { known: key, from });

// What went wrong, shown after the message, so that a picture of the page tells it: "MEGA -3", "TypeError"...
function cause(error) {
  const e = error?.from || error;
  const number = /\((-\d+)\)/.exec(e?.message || '')?.[1];
  return number ? `MEGA ${number}` : e?.known ? '' : e?.name || '';
}

// ---- MEGA
const mega = () => import('./vendor/megajs/megajs.mjs');
const inTime = (promise, ms = 60000) => Promise.race([promise,
  new Promise((_, reject) => setTimeout(() => reject(known('musicFailed')), ms))]);

async function signIn() {
  const email = $('musicEmail').value.trim();
  const password = $('musicPassword').value;
  const second = $('musicSecond').value.replace(/\D/g, '');
  if (!email || !password) { say('musicNeedLogin', {}, true); return; }
  say('musicSigningIn');
  const { Storage } = await mega();
  try {
    storage = keepPoint(new Storage({ email, password, ...(second ? { secondFactorCode: second } : {}), keepalive: false }));
    await inTime(storage.ready);
    await inTime(catchUp(storage));
  } catch (error) {
    storage = null;
    if (/\(-26\)/.test(error?.message)) {
      $('musicSecondRow').hidden = false;
      say('musicSecondNeeded');
      $('musicSecond').focus();
      return;
    }
    throw error;
  }
  $('musicPassword').value = $('musicSecond').value = '';
  $('musicSecondRow').hidden = true;
  // The session, never the password. (Storage.toJSON would keep the address and the second code too.)
  const { key, sid, user, name } = storage.toJSON();
  if ($('musicRemember').checked) localStorage.setItem(SESSION, JSON.stringify({ key, sid, user, name, options: {} }));
  await openFolder();
  await afterOpen();
}

async function resume() {
  say('musicOpening');
  const { Storage } = await mega();
  try {
    storage = keepPoint(Storage.fromJSON({ ...JSON.parse(localStorage.getItem(SESSION)), options: { keepalive: false } }));
    await inTime(storage.reload(true));
    await inTime(catchUp(storage));
    await openFolder();
  } catch (error) {
    storage = folder = null;
    if (/\(-(15|9)\)/.test(error?.message)) {  // closed from MEGA: sign in again
      localStorage.removeItem(SESSION);
      say('musicAgain');
      return;
    }
    throw error;
  }
  say(null);
}

async function openFolder() {
  folder = (storage.root.children || []).find((f) => f.directory && f.name === FOLDER) ||
    await inTime(storage.root.mkdir(FOLDER));
  // MEGA may not give the folder's share key back: the one this device kept (songs added without it do not reach the link)
  const saved = JSON.parse(localStorage.getItem(SESSION) || '{}').share;
  if (saved && folder.shared && saved[0] === folder.nodeId) storage.shareKeys[folder.nodeId] ??= (await mega()).Storage
    .fromJSON({ key: saved[1], sid: '', options: {} }).key;
  if (folder.shared && !storage.shareKeys[folder.nodeId]) {  // shared from MEGA's own page or programs
    try {
      const { av } = await inTime(storage.api.request({ a: 'uga', u: storage.user, ua: '^!keys', v: 1 }), 20000);
      const key = (await openKeys(new Uint8Array(storage.key), av))[folder.nodeId];
      if (key) storage.shareKeys[folder.nodeId] = (await mega()).Storage.fromJSON({ key, sid: '', options: {} }).key;
    } catch (error) {
      console.warn(error);
    }
  }
  // The list has to be the console's. Without it the page still works: a failure here is no reason to stop.
  if (folder.shared && storage.shareKeys[folder.nodeId]) {
    try {
      await inTime(fillFromLink((await mega()).File, storage, folder, folderLink(await inTime(folder.shareFolder({})))), 20000);
    } catch (error) {
      console.warn(error);
    }
  }
  await readIni().catch((error) => console.warn(error));
}

// ---- Titles and bands
const namesFiles = () => folder.children.filter((f) => !f.directory && (f.name || '').toLowerCase() === INI);

async function readIni() {
  const file = namesFiles().at(-1);
  namesText = file ? new TextDecoder().decode(await inTime(file.downloadBuffer({}))) : '';
  names = readNames(namesText);
}

async function swapName(file) {
  await readIni();  // it may have changed since
  const { title, band } = nameOf(names, file.name);
  const text = writeName(namesText, file.name, { title: band, band: title });
  const old = namesFiles();
  const bytes = new TextEncoder().encode(text);
  await inTime(folder.upload({ name: INI, size: bytes.length }, bytes).complete);
  for (const f of old) {  // the new one is there already
    await inTime(f.delete());
    folder.children = folder.children.filter((g) => g !== f);
  }
  namesText = text;
  names = readNames(text);
  say('musicSwapped', { title: band, band: title });
}

// The folder's link; a new one when the player removed the last from MEGA's own page.
async function shareLink() {
  let url;
  try {
    url = await inTime(folder.shareFolder({}));
  } catch (error) {
    // Only when MEGA itself says there is no link: after a network failure, a new one would unlink the consoles.
    const code = /\((-\d+)\)/.exec(error?.message || '')?.[1];
    if (!storage.shareKeys[folder.nodeId] || !code || ['-3', '-4', '-18'].includes(code)) throw error;
    delete storage.shareKeys[folder.nodeId];
    url = await inTime(folder.shareFolder({}));
  }
  const link = folderLink(url);
  if (!link) throw known('musicFailed');
  folder.shared = true;
  const kept = localStorage.getItem(SESSION);
  if (kept) localStorage.setItem(SESSION, JSON.stringify({ ...JSON.parse(kept), share: [folder.nodeId, link.split('#')[1]] }));
  return link;
}

// Signed in from the QR code: the console at once, with no more touches.
async function afterOpen() {
  if (CODE.test(cleanCode($('musicCode').value))) await link();
  else say(null);
}

async function signOut() {
  const old = storage;
  storage = folder = null;
  askLink = false;
  localStorage.removeItem(SESSION);
  say('musicSignedOut');
  if (old) await inTime(old.close(), 10000).catch(() => {});
}

// ---- The console
async function send(url) {
  const code = cleanCode($('musicCode').value);
  if (!CODE.test(code)) { say('musicNeedCode', {}, true); $('musicCode').focus(); return; }
  const { service } = await fetch('./music.json', { cache: 'no-cache' }).then((r) => r.json());
  if (!service) throw new LinkError('network');
  say('musicSending');
  const received = await sendLink(linkService(service), { code, fingerprint }, url);
  $('musicCode').value = '';
  fingerprint = '';
  say(received ? 'musicLinked' : 'musicSent');
}

async function link() {
  say('musicSending');
  let url;
  try {
    url = await shareLink();
  } catch (error) {
    if (!folder.shared) delete storage.shareKeys[folder.nodeId];  // a key MEGA did not take: no song may go under it
    if (reason(error) !== 'musicFailed') throw error;
    askLink = true;
    throw known('musicShareFailed', error);
  }
  askLink = false;
  await send(url);
}

// The same session with the account read again: the link made on mega.nz and its key.
async function reopen() {
  const { Storage } = await mega();
  const { key, sid, user, name } = storage.toJSON();
  const fresh = keepPoint(Storage.fromJSON({ key, sid, user, name, options: { keepalive: false } }));
  await inTime(fresh.reload(true));
  await inTime(catchUp(fresh));
  storage = fresh;
  await openFolder();
}

async function linkPasted() {
  const url = folderLink($('musicPaste').value);
  if (!url) { say('musicBadLink', {}, true); return; }
  await send(url);
  if (!folder || !askLink || message?.bad) return;
  askLink = false;
  $('musicPaste').value = '';
  render();
  await reopen().catch((error) => console.warn(error));
}

// ---- The songs
const songs = () => (folder?.children || []).filter((f) => !f.directory && /\.mp3$/i.test(f.name || ''))
  .sort((a, b) => a.name.localeCompare(b.name));

async function addSongs(files) {
  const good = files.filter((f) => /\.mp3$/i.test(f.name) && f.size > 0 && f.size <= MAX_SONG);
  const here = new Set(songs().map((f) => `${f.name} ${f.size}`));
  const fresh = good.filter((f) => !here.has(`${f.name} ${f.size}`));
  let done = 0;
  for (const file of fresh) {
    say('musicAdding', { n: done + 1, total: fresh.length, name: file.name });
    const bytes = new Uint8Array(await file.arrayBuffer());
    await folder.upload({ name: file.name, size: bytes.length }, bytes).complete;
    ++done;
  }
  const skipped = files.length - good.length;
  if (skipped) say('musicSkipped', { n: done, skipped }, true);
  else say(folder.shared && !storage.shareKeys[folder.nodeId] ? 'musicAddedLink' : 'musicAdded', { n: done });
}

async function removeSong(file) {
  if (!confirm(t('musicRemoveAsk', { name: file.name }))) return;
  await inTime(file.delete());   // to MEGA's rubbish bin
  folder.children = folder.children.filter((f) => f !== file);
  say('musicRemoved', { name: file.name });
}

// ---- The page
export function render() {
  if (!$('musicLogin')) return;
  const open = !!folder;
  $('musicLogin').hidden = open;
  $('musicOpen').hidden = !open;
  $('musicPasteBox').hidden = open && !askLink;
  $('musicPasteBox').classList.toggle('asked', open && askLink);
  if (open && askLink) $('musicPasteBox').open = true;
  const status = $('musicStatus');
  status.hidden = !message;
  status.textContent = message ? t(message.key, message.values) + (message.code ? ` (${message.code})` : '') : '';
  status.classList.toggle('bad', !!message?.bad);
  for (const b of document.querySelectorAll('#music button, #music input')) b.disabled = busy && !b.classList.contains('back-to-steps');
  if (!open) return;
  const list = songs();
  $('musicCount').textContent = t(list.length ? 'musicSongs' : 'musicNoSongs', { n: list.length });
  const hidden = unreadable(folder);
  $('musicHidden').hidden = !hidden;
  $('musicHidden').textContent = hidden ? t('musicHidden', { n: hidden }) : '';
  $('musicSwapHelp').hidden = !list.length;
  $('musicList').replaceChildren(...list.map((file) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    const { title, band } = nameOf(names, file.name);
    name.textContent = title;
    if (band) {
      const by = document.createElement('small');
      by.textContent = band;
      name.append(by);
    }
    const swap = document.createElement('button');
    swap.type = 'button';
    swap.textContent = '⇄';
    swap.title = t('musicSwap');
    swap.setAttribute('aria-label', `${t('musicSwap')}: ${file.name}`);
    swap.hidden = !band;
    swap.disabled = busy;
    swap.addEventListener('click', () => run(() => swapName(file)));
    const size = document.createElement('span');
    size.className = 'size';
    size.textContent = `${(file.size / 1048576).toFixed(1)} MB`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = t('musicRemove');
    remove.setAttribute('aria-label', `${t('musicRemove')}: ${file.name}`);
    remove.disabled = busy;
    remove.addEventListener('click', () => run(() => removeSong(file)));
    li.append(name, swap, size, remove);
    return li;
  }));
}
