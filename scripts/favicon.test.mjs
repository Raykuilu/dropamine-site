// Icône du site dans Google (05/12, CHEF) : Google montrait le globe générique (/favicon.ico en 404, icône 512 px de 100 Ko).
// Toutes les pages : /favicon.ico (48×48) et /icons/icon-192.png (multiple de 48), en chemins absolus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGuides, guideFiles } from './guides-pages.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url));
const IC = '<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icons/icon-192.png" sizes="192x192">';
const icons = h => [...h.matchAll(/<link rel="icon"[^>]*>/g)].map(m => m[0]).join('');

test('favicon.ico : vraie icône 48×48 (en-tête ICO, une image)', () => {
  const b = read('site/favicon.ico');
  assert.deepEqual([b.readUInt16LE(0), b.readUInt16LE(2), b.readUInt16LE(4)], [0, 1, 1]);
  assert.deepEqual([b[6], b[7]], [48, 48]);
  const p = read('site/icons/icon-192.png');
  assert.deepEqual([p.readUInt32BE(16), p.readUInt32BE(20)], [192, 192]);
});

test('icône : la même partout, en chemins absolus (pages du site, 404, pages générées)', () => {
  for (const f of ['site/index.html', 'site/404.html', 'site/tt/index.html']) assert.equal(icons(read(f).toString()), IC, f);
  assert.match(read('site/index.html').toString(), /<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png">/);
  for (const f of ['scripts/wrapped-pages.mjs', 'scripts/preview.mjs']) assert.ok(read(f).toString().includes(IC), f);
  for (const [p, h] of Object.entries(guideFiles(loadGuides()))) assert.equal(icons(h), IC, p);
});
