import { listIsoFiles } from './lib/iso.js';
import { identifyGame, lzxStep, programPath } from './lib/installer.js';
import { prepareLsfg } from './lib/lsfg.js';
import { ZipWriter } from './lib/zip.js';
import { render as renderMusic, startMusic } from './music.js';
import { describeLanguage, FLAGS } from './lib/flags.js';
import { LANGUAGES, editionName, formatSize, getLanguage, languageName, preferredLanguage, setLanguage, t } from './lib/i18n.js';

const chosen = document.getElementById('chosen');
const create = document.getElementById('create');
const update = document.getElementById('update');
const bar = document.getElementById('bar');
const logBox = document.getElementById('log');
const detected = document.getElementById('detected');
const flag = document.getElementById('flag');
const language = document.getElementById('language');
const edition = document.getElementById('edition');
const fingerprint = document.getElementById('fingerprint');
const reportBox = document.getElementById('reportBox');
const reportIntro = document.getElementById('reportIntro');
const report = document.getElementById('report');
const languages = document.getElementById('languages');
const menu = document.getElementById('menu');
const menuButton = document.getElementById('menuButton');
const menuClose = document.getElementById('menuClose');
const menuBackdrop = document.getElementById('menuBackdrop');

// The side menu: the three-line button opens it; the cross, the dark backdrop, Escape or choosing a link close it.
function setMenuOpen(open) {
  document.body.classList.toggle('menu-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  if (open) {
    menuClose.focus();
  } else if (menu.contains(document.activeElement)) {
    menuButton.focus();
  }
}
menuButton.addEventListener('click', () => setMenuOpen(true));
menuClose.addEventListener('click', () => setMenuOpen(false));
menuBackdrop.addEventListener('click', () => setMenuOpen(false));
menu.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenuOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('menu-open')) setMenuOpen(false);
});
// The button sits at the left edge of the steps, not of the window (on narrow screens, 12px from the edge).
const main = document.querySelector('main');
function placeMenuButton() {
  menuButton.style.left = Math.max(12, Math.round(main.getBoundingClientRect().left + 16)) + 'px';
}
window.addEventListener('resize', placeMenuButton);
window.addEventListener('load', placeMenuButton);
// the column settles after the fonts, the language bar and the texts arrive: follow it as it changes size
new ResizeObserver(placeMenuButton).observe(main);
placeMenuButton();

// The menu's pages take the place of the steps; a step's address (#step1) brings them back. The steps only hide,
// so a package being made goes on.
startMusic();
const steps = ['step1', 'step2', 'step3', 'step4'].map((id) => document.getElementById(id));
const pages = [...document.querySelectorAll('main > section.page')];
function showPage() {
  const hash = location.hash;
  const page = pages.find((p) => hash === `#${p.id}`);
  if (!page && hash !== '' && !hash.startsWith('#step')) return;
  for (const p of pages) p.hidden = p !== page;
  for (const step of steps) step.hidden = Boolean(page);
  document.getElementById('steps').hidden = Boolean(page);
  const current = page ? `#${page.id}` : '#step1';
  for (const a of menu.querySelectorAll('a')) {
    if (a.getAttribute('href') === current) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => {
  showPage();
});
for (const button of document.querySelectorAll('.back-to-steps')) {
  button.addEventListener('click', () => { location.hash = '#step1'; });
}
showPage();

const manifest = fetch('./release/manifest.json').then((r) => r.json());
const LANGUAGE_KEY = 'nfsmw-nx.language';
let source = null;
let check = 0;
// What the page shows about the chosen game, kept as data so it can be drawn again in another language.
let chosenView = null;
let detectedView = null;
// the frame that opened the last download
let downloadFrame = null;

// On a computer, the steps and what is under them (in one column, down to the signature) are seen at once: the page is scaled to the window, within
// what reads well. Only while nothing is chosen, so the size does not change during the work. Phones just scroll.
const blocks = document.querySelector('main');
function fitToWindow() {
  if (source || steps[0].hidden || logBox.childElementCount) {
    return;
  }
  blocks.style.zoom = '';
  if (window.innerWidth < 700) {
    return;
  }
  blocks.style.minHeight = '0';
  const last = document.querySelector(window.innerWidth < 1100 ? '.signature' : '.legal');
  let zoom = 1;
  // measured again after scaling: a line may break at another word
  for (let pass = 0; pass < 3; pass++) {
    const bottom = last.getBoundingClientRect().bottom + window.scrollY;
    if (pass && bottom <= window.innerHeight) {
      break;
    }
    zoom = Math.max(0.9, Math.min(1, (zoom * (window.innerHeight - 12)) / bottom));
    blocks.style.zoom = String(zoom);
  }
  blocks.style.minHeight = '';
}
window.addEventListener('resize', fitToWindow);
window.addEventListener('hashchange', fitToWindow);
document.fonts.ready.then(fitToWindow);

function log(text, error = false) {
  const line = document.createElement('div');
  line.textContent = text;
  if (error) {
    line.className = 'error';
  }
  logBox.appendChild(line);
  logBox.scrollTop = logBox.scrollHeight;
}

function renderChosen() {
  if (!chosenView) {
    chosen.textContent = t('nothingChosen');
  } else if (chosenView.count === undefined) {
    chosen.textContent = t('chosenFile', { name: chosenView.name, size: formatSize(chosenView.size) });
  } else {
    // a folder with default.xex alone is enough for the report of an edition
    chosen.textContent = t(chosenView.count === 1 ? 'chosenFolderOne' : 'chosenFolder',
      { name: chosenView.name, count: chosenView.count, size: formatSize(chosenView.size) });
  }
}

function showDetected(state, languageText, editionText, svg = '', hash = '') {
  detected.hidden = false;
  detected.className = `detected ${state}`;
  flag.innerHTML = svg;
  flag.hidden = !svg;
  language.textContent = languageText;
  edition.textContent = editionText;
  edition.className = `edition ${state}`;
  fingerprint.textContent = hash;
  fingerprint.hidden = !hash;
}

function renderDetected() {
  const v = detectedView;
  if (!v) {
    detected.hidden = true;
    return;
  }
  // an edition or a disc without a build: the player can send us a report of it
  reportBox.hidden = v.kind !== 'unsupported' && v.kind !== 'discUntested';
  reportIntro.textContent = t(v.executableOnly ? 'reportIntroExecutable' : 'reportIntro');
  const lang = v.lang;
  switch (v.kind) {
    case 'checking':
      showDetected('', t('checking'), '');
      break;
    case 'supported':
      showDetected('good', languageName(lang), t('supported', { edition: editionName(v.edition) }), lang.svg);
      break;
    case 'discUntested':
      showDetected('bad', languageName(lang), t('discUntested', { edition: editionName(v.edition) }), lang.svg, v.hash);
      break;
    case 'unsupported':
      // default.xex alone has no movies to tell its language: the box names the file instead
      if (v.executableOnly) {
        showDetected('bad', 'default.xex', t('unsupported'), '', v.hash);
      } else {
        showDetected('bad', languageName(lang), t('unsupported'), lang.svg, v.hash);
      }
      break;
    case 'executableOnly':
      showDetected('bad', 'default.xex', t('executableOnly', { edition: editionName(v.edition) }));
      break;
    case 'notComplete':
      showDetected('bad', t('notComplete'), v.code ? t(v.code) : v.message);
      break;
    case 'notIso':
      showDetected('bad', t('notIso'), v.message);
      break;
  }
}

// Step 4: the shaders of the optional frame generation, made here from the player's Lossless.dll (lib/lsfg.js) and saved
// in a zip of their own. The game looks for them in its folder, lsfg/Cache/<Mode>. The file stays on the computer.
const dllInput = document.getElementById('dll');
const lsfgState = document.getElementById('lsfgState');
let lsfgView = null;
function renderLsfg(view = lsfgView) {
  lsfgView = view;
  lsfgState.textContent = view ? t(view.key, view) : '';
  lsfgState.className = `chosen ${view?.kind || ''}`;
  document.getElementById('lsfgChoose').classList.toggle('off', dllInput.disabled);
}
dllInput.addEventListener('change', async () => {
  const file = dllInput.files[0];
  if (!file || dllInput.disabled) {
    return;
  }
  dllInput.disabled = true;
  let view;
  try {
    const shaders = await prepareLsfg(file, (mode) => {
      renderLsfg({ key: 'lsfgMaking', step: mode === 'performance' ? 1 : 2 });
    });
    const parts = [];
    const zip = new ZipWriter({ write: async (bytes) => { parts.push(bytes); }, close: async () => {} });
    for (const shader of shaders) {
      await zip.addBytes(`nfsmw-nx/${shader.path}`, shader.data);
    }
    await zip.finish();
    saveBlob('nfsmw-nx-lsfg.zip', new Blob(parts, { type: 'application/zip' }));
    view = { key: 'lsfgDone', kind: 'good' };
  } catch (error) {
    view = error.message === 'notDll'
      ? { key: 'lsfgNotDll', kind: 'bad', name: file.name }
      : /^lossless_version|shader_set_unknown/.test(error.message)
        ? { key: 'lsfgVersion', kind: 'bad', name: file.name }
        : { key: 'lsfgFailed', kind: 'bad', name: file.name, message: error.message };
  }
  // the same file can be chosen again
  dllInput.value = '';
  dllInput.disabled = false;
  renderLsfg(view);
});

function applyLanguage(code) {
  setLanguage(code);
  document.documentElement.lang = getLanguage();
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  // our own texts, with <strong>, <code> and the Sphaira link
  for (const el of document.querySelectorAll('[data-i18n-html]')) {
    el.innerHTML = t(el.dataset.i18nHtml);
  }
  const title = document.querySelector('[data-i18n-html="siteTitle"]').cloneNode(true);
  for (const el of title.querySelectorAll('[aria-label]')) el.textContent = el.getAttribute('aria-label');
  document.title = title.textContent;
  languages.setAttribute('aria-label', t('languageBar'));
  menuButton.setAttribute('aria-label', t('menuOpen'));
  menuClose.setAttribute('aria-label', t('menuClose'));
  menu.setAttribute('aria-label', t('menuTitle'));
  renderMusic();
  for (const button of languages.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === getLanguage()));
  }
  renderChosen();
  renderDetected();
  renderLsfg();
  fitToWindow();
}

for (const { code, name, flag: flagName } of LANGUAGES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.lang = code;
  button.title = name;
  button.setAttribute('aria-label', name);
  button.setAttribute('lang', code);
  button.innerHTML = FLAGS[flagName];
  button.addEventListener('click', () => {
    applyLanguage(code);
    try {
      localStorage.setItem(LANGUAGE_KEY, code);
    } catch {
      // private windows and blocked storage: the choice just lasts for this visit
    }
  });
  languages.appendChild(button);
}
let saved = null;
try {
  saved = localStorage.getItem(LANGUAGE_KEY);
} catch {
  saved = null;
}
applyLanguage(preferredLanguage(saved));

// The LZX step, loaded the first time an executable is not known by its file fingerprint: a known program rebuilt
// by another tool is then recognised by its decompressed image.
let lzxModule = null;
async function decompressLzx(compressed, bits, size) {
  lzxModule ??= import('./wasm/lzx.mjs').then(({ default: create }) => create({ print: () => {}, printErr: () => {} }));
  return lzxStep(await lzxModule)(compressed, bits, size);
}

// Identifies the game as soon as it is chosen: executable fingerprint, edition and disc language.
async function identify(files) {
  const id = ++check;
  setButtons(false);
  detectedView = { kind: 'checking' };
  renderDetected();
  try {
    // default.xex alone is enough to name the edition and to make a report; the package needs the whole game
    const game = await identifyGame(files, await manifest, { executableOnly: true, decompressLzx });
    if (id !== check) {
      return;
    }
    const lang = describeLanguage(game.languages[0]);
    if (!game.complete) {
      detectedView = game.edition
        ? { kind: 'executableOnly', edition: game.edition }
        : { kind: 'unsupported', executableOnly: true, hash: game.xexHash };
    } else if (game.build) {
      detectedView = { kind: 'supported', lang, edition: game.build.edition };
      setButtons(true);
      // the program of this edition is kept by the browser now, so the package can be made even if the
      // connection drops before it is
      const url = new URL(programPath(game.build), location.href).href;
      helper.then((controller) => controller.postMessage({ type: 'keep-program', url }), () => {});
    } else if (game.edition) {
      detectedView = { kind: 'discUntested', lang, edition: game.edition, hash: game.xexHash };
    } else {
      detectedView = { kind: 'unsupported', lang, hash: game.xexHash };
    }
  } catch (error) {
    if (id !== check) {
      return;
    }
    detectedView = { kind: 'notComplete', code: error.code, message: error.message };
  }
  renderDetected();
}

document.getElementById('iso').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) {
    return;
  }
  source = { kind: 'iso', file };
  chosenView = { name: file.name, size: file.size };
  renderChosen();
  try {
    await identify(await listIsoFiles(file));
  } catch (error) {
    detectedView = { kind: 'notIso', message: error.message };
    renderDetected();
  }
});

document.getElementById('folder').addEventListener('change', async (event) => {
  const list = [...event.target.files];
  if (!list.length) {
    return;
  }
  const top = list[0].webkitRelativePath.split('/')[0] + '/';
  const entries = list.map((file) => ({
    path: file.webkitRelativePath.startsWith(top) ? file.webkitRelativePath.slice(top.length) : file.webkitRelativePath,
    file,
  }));
  source = { kind: 'folder', entries };
  chosenView = { name: top.slice(0, -1), count: list.length, size: list.reduce((sum, f) => sum + f.size, 0) };
  renderChosen();
  await identify(entries.map(({ path, file }) => ({
    path,
    size: file.size,
    read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
  })));
});

// The zip is served by sw.js as a normal browser download, streamed while it is being generated.
async function downloadHelper() {
  if (!('serviceWorker' in navigator)) {
    throw new Error('noStreaming');
  }
  // the browser checks sw.js itself with the server on every visit, not with its own cache (see fetchFresh in sw.js)
  await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  const registration = await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) {
    // a new version of the page brings a new sw.js, which takes over this page while it is open: the files of this
    // visit came through the old one, so the page loads again once, unless the player has already chosen a game
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!detectedView && !reloading) {
        reloading = true;
        location.reload();
      }
    });
  }
  if (!navigator.serviceWorker.controller) {
    const claimed = new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    // a forced reload (Ctrl+F5) opens the page without its service worker, which then has to take it back
    registration.active.postMessage({ type: 'claim' });
    await claimed;
  }
  // a copy of every page file, so the page can be used again without a connection
  navigator.serviceWorker.controller.postMessage({ type: 'keep-page' });
  return navigator.serviceWorker.controller;
}
let reloading = false;
if ('serviceWorker' in navigator) {
  // sw.js asks every open page which version it is when a new version takes over: this one answers, so it is not
  // reloaded under the player (see refreshOldPages in sw.js)
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'version' && event.ports[0]) {
      event.ports[0].postMessage('current');
    }
  });
  navigator.serviceWorker.startMessages();
}
const helper = downloadHelper();
helper.catch(() => {});

function setButtons(enabled) {
  create.disabled = !enabled;
  update.disabled = !enabled;
}

// update: only the program, its settings and the shaders, for a folder that is already on the SD card.
async function makePackage(onlyUpdate) {
  if (!source) {
    return;
  }
  let controller;
  try {
    controller = await helper;
  } catch (error) {
    log(t('error', { message: error.message === 'noStreaming' ? t('noStreaming') : error.message }), true);
    return;
  }
  const filename = onlyUpdate ? 'nfsmw-nx-update.zip' : 'nfsmw-nx.zip';
  setButtons(false);
  bar.hidden = false;
  bar.value = 0;
  logBox.textContent = '';
  const started = Date.now();
  const channel = new MessageChannel();
  const keepAlive = setInterval(() => controller.postMessage({ type: 'ping' }), 10000);
  const worker = new Worker('./worker.js', { type: 'module' });
  const finish = () => {
    clearInterval(keepAlive);
    worker.terminate();
    setButtons(true);
  };
  worker.onmessage = async ({ data }) => {
    if (data.type === 'log') {
      log(data.text);
    } else if (data.type === 'progress') {
      bar.value = data.fraction;
    } else if (data.type === 'size') {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const ack = new MessageChannel();
      const registered = new Promise((resolve) => (ack.port1.onmessage = resolve));
      controller.postMessage({ type: 'download', id, filename, size: data.size }, [channel.port2, ack.port2]);
      await registered;
      // a hidden frame opens the download: its request is a navigation, which always reaches the service worker
      // (Chrome sends the request of an <a download> link straight to the network, where the file does not exist)
      downloadFrame?.remove();
      downloadFrame = document.createElement('iframe');
      downloadFrame.hidden = true;
      downloadFrame.src = `./download/${id}/${filename}`;
      document.body.appendChild(downloadFrame);
      log(t('downloadStarted', { size: formatSize(data.size) }));
    } else if (data.type === 'done') {
      bar.value = 1;
      log(t('finished', { seconds: Math.round((Date.now() - started) / 1000) }));
      finish();
    } else if (data.type === 'error') {
      log(t('error', { message: data.message }), true);
      finish();
    }
  };
  worker.onerror = (event) => {
    log(t('error', { message: event.message }), true);
    finish();
  };
  worker.postMessage({ ...source, lang: getLanguage(), update: onlyUpdate, port: channel.port1 }, [channel.port1]);
}

// A small text file made in the page: a link to it opens as a normal download (it never reaches the network).
function saveText(filename, text) {
  saveBlob(filename, new Blob([text], { type: 'text/plain' }));
}

function saveBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// The report of an edition without a build: its fingerprints and the list of its files, saved as a text file.
function makeReport() {
  if (!source) {
    return;
  }
  report.disabled = true;
  bar.hidden = false;
  bar.value = 0;
  logBox.textContent = '';
  log(t('logReport'));
  const started = Date.now();
  const worker = new Worker('./worker.js', { type: 'module' });
  const finish = () => {
    worker.terminate();
    report.disabled = false;
  };
  worker.onmessage = ({ data }) => {
    if (data.type === 'log') {
      log(data.text);
    } else if (data.type === 'progress') {
      bar.value = data.fraction;
    } else if (data.type === 'report') {
      bar.value = 1;
      saveText('nfsmw-nx-report.txt', data.text);
      log(t('reportSaved'));
      log(t('finished', { seconds: Math.round((Date.now() - started) / 1000) }));
      finish();
    } else if (data.type === 'error') {
      log(t('error', { message: data.message }), true);
      finish();
    }
  };
  worker.onerror = (event) => {
    log(t('error', { message: event.message }), true);
    finish();
  };
  worker.postMessage({ ...source, lang: getLanguage(), report: true });
}

create.addEventListener('click', () => makePackage(false));
update.addEventListener('click', () => makePackage(true));
report.addEventListener('click', makeReport);
