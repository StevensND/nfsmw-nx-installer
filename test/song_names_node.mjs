// lib/song_names.js. node test/song_names_node.mjs
import assert from 'node:assert';
import { nameOf, readNames, writeName } from '../lib/song_names.js';
const old = '# Títulos\r\n\r\n[This Fire - Killswitch Engage.mp3]\r\ntitulo=This Fire\r\nartista=Killswitch Engage\r\nalbum=As Daylight Dies\r\n';
const file = 'LosT - Bring Me The Horizon.mp3';
assert.deepEqual(nameOf(readNames(old), file), { title: 'Bring Me The Horizon', band: 'LosT' });
const text = writeName(old, file, { title: 'LosT', band: 'Bring Me The Horizon' });
assert.deepEqual(nameOf(readNames(text), file), { title: 'LosT', band: 'Bring Me The Horizon' });
assert.deepEqual(nameOf(readNames(text), 'This Fire - Killswitch Engage.mp3'), { title: 'This Fire', band: 'Killswitch Engage' });
const again = writeName(text, 'This Fire - Killswitch Engage.mp3', { title: 'A', band: 'B' });
assert.match(again, /^# Títulos\n\n\[This Fire - Killswitch Engage\.mp3\]\ntitulo=A\nartista=B\nalbum=As Daylight Dies\n\n\[LosT/);
assert.equal(again.match(/\[LosT/g).length, 1);
assert.deepEqual(nameOf(readNames(writeName('', 'x - y.mp3', { title: 'x', band: 'y' })), 'x - y.mp3'), { title: 'x', band: 'y' });
assert.deepEqual(nameOf(new Map(), 'alone.MP3'), { title: 'alone', band: '' });
console.log('song names: ok');
