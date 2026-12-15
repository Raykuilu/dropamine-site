// Aperçus de liens (15/12, user : « J'ai vu des liens anglais avec image fr ») : la vignette est dans la langue du lien.
// og.jpg porte du français (« Chaque compétence. Chaque +1. ») : pages françaises seulement ; og-en.jpg pour l'anglais et toute autre langue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noelPage } from './noel-pages.mjs';
import { ogImg } from './guides-pages.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const img = h => [...h.matchAll(/<meta (?:property|name)="(?:og:image|twitter:image)" content="([^"]+)"/g)].map(m => m[1]);

test('og-en.jpg : JPEG 1200 × 630, à côté de og.jpg', () => {
  for (const f of ['og-en.jpg', 'og.jpg']) {
    const b = readFileSync(new URL('../site/img/' + f, import.meta.url)); assert.equal(b.readUInt16BE(0), 0xffd8, f);
    let i = 2; while (i < b.length && !(b[i] === 0xff && b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2)) i += 2 + b.readUInt16BE(i + 2);
    assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [1200, 630], f); assert.ok(b.length < 120e3, f);
  }
});

test('accueil (anglais par défaut) : image anglaise', () => {
  const h = read('site/index.html'); assert.match(h, /<html lang="en"/); assert.deepEqual(img(h), ['https://dropamine.app/img/og-en.jpg']);
});

test('guides, Noël, Raids : image générique dans la langue de la page', () => {
  assert.equal(ogImg('en'), 'https://dropamine.app/img/og-en.jpg'); assert.equal(ogImg('fr'), 'https://dropamine.app/img/og.jpg'); assert.equal(ogImg('de'), 'https://dropamine.app/img/og-en.jpg');
  const g = read('scripts/guides-pages.mjs'); assert.ok(!g.includes("/img/og.jpg'") && !g.includes('/img/og.jpg`'), 'plus d’og.jpg écrit en dur dans les guides');
  const app = read('site/app.js'), data = JSON.parse(read('site/data/noel.json'));
  assert.deepEqual(img(noelPage('en', app, data)), ['https://dropamine.app/img/og-en.jpg', 'https://dropamine.app/img/og-en.jpg']);
  assert.deepEqual(img(noelPage('fr', app, data)), ['https://dropamine.app/img/og.jpg', 'https://dropamine.app/img/og.jpg']);
  assert.match(read('scripts/raids-og.mjs'), /: `\$\{SITE\}\/img\/\$\{lang === 'fr' \? 'og\.jpg' : 'og-en\.jpg'\}`;/);
});

test('Wrapped : le lien partagé écrit sa langue (/w/ est en anglais sans ?l=fr)', () => {
  assert.match(read('site/app.js'), /\$\{fr\(\) \? '\?l=fr' : '\?l=en'\}`; \};/);
  assert.match(read('server/wrapped-og.mjs'), /lang = url\.searchParams\.get\('l'\) === 'fr' \? 'fr' : 'en';   \/\/ 03\/12 : anglais par défaut/);
});
