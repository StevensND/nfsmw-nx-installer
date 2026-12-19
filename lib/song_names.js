// Title and band of each song. The game takes them from canciones.ini in the folder, then from the MP3's tags, then from
// the file's name read as "band - title" (nfsmw_musica_propia.cpp). A name alone does not say which of the two goes
// first, so the page lets the player swap them and writes canciones.ini.
export const INI = 'canciones.ini';
const HEAD = `# Titles of the songs for the game's song notice, written by the Music page.
# One section per file. They come before the MP3's tags and the file's name.
`;
const section = (line) => /^\s*\[(.*)\]\s*$/.exec(line)?.[1].trim();

export function readNames(text) {
  const names = new Map();
  let now = null;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (/^\s*[#;]/.test(line)) continue;
    const file = section(line);
    if (file !== undefined) names.set(file, now = {});
    const pair = now && /^\s*(titulo|title|artista|artist)\s*=\s*(.*?)\s*$/i.exec(line);
    if (pair) now[/^t/i.test(pair[1]) ? 'title' : 'band'] = pair[2];
  }
  return names;
}

export function fromFile(name) {
  const base = name.replace(/\.mp3$/i, '');
  const dash = base.indexOf(' - ');
  return dash < 0 ? { title: base, band: '' } : { band: base.slice(0, dash).trim(), title: base.slice(dash + 3).trim() };
}

export function nameOf(names, file) {
  const own = names.get(file) || {}, read = fromFile(file);
  return { title: own.title || read.title, band: own.band || read.band };
}

// The same text with that song's title and band; everything else (comments, albums, other songs) stays.
export function writeName(text, file, { title, band }) {
  const lines = (text.trim() ? text.replace(/^\uFEFF/, '') : HEAD).split(/\r?\n/);
  const at = lines.findLastIndex((line) => !/^\s*[#;]/.test(line) && section(line) === file);
  const values = [`titulo=${title}`, `artista=${band}`];
  if (at < 0) {
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    return [...lines, '', `[${file}]`, ...values, ''].join('\n');
  }
  let end = at + 1;
  while (end < lines.length && section(lines[end]) === undefined) ++end;
  const rest = lines.slice(at + 1, end).filter((line) => !/^\s*(titulo|title|artista|artist)\s*=/i.test(line));
  lines.splice(at + 1, end - at - 1, ...values, ...rest);
  return lines.join('\n');
}
