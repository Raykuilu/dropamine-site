// Boutons de partage de la page finale du Wrapped (03/12, user) : site (app.js) et page /w/ (site-chrome, wrShareRow) ;
// liens d'intention officiels, aucun script tiers, noopener, un seul lien public (WR_PUB), mêmes emblèmes des deux côtés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wrShareRow, WR_PUB, SOC_PATHS } from './site-chrome.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'site', 'app.js'), 'utf8');

test('partage : une constante pour le lien public, la même sur le site et sur /w/', () => {
  assert.equal((app.match(/https:\/\/api\.dropamine\.app\/w\//g) || []).length, 0, 'le lien /w/ passe par WR_PUB');
  assert.match(app, /const WR_PUB = '(.+?)';/);
  assert.equal(app.match(/const WR_PUB = '(.+?)';/)[1], WR_PUB);
  for (const [k, d] of Object.entries(SOC_PATHS)) assert.ok(app.includes(JSON.stringify(d)), k + ' : même emblème');
});

test('partage /w/ : réseaux, Copier le lien, Partager (téléphone), tout échappé, noopener, aucun script tiers', () => {
  const h = wrShareRow({ region: 'eu', slug: 'nagazach-heal', name: 'Nagazach "<b>"', title: "l'Aventurier", lang: 'fr' });
  for (const k of ['whatsapp', 'x', 'reddit', 'facebook', 'telegram']) assert.match(h, new RegExp(`data-soc="${k}"`));
  assert.match(h, /https:\/\/wa\.me\/\?text=/); assert.match(h, /https:\/\/x\.com\/intent\/post\?text=/);
  assert.match(h, /https:\/\/www\.reddit\.com\/submit\?url=/); assert.match(h, /https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=/);
  assert.match(h, /https:\/\/t\.me\/share\/url\?url=/);
  assert.match(h, /Mon Forever Wrapped 2026 : Nagazach/);
  assert.doesNotMatch(h, /<b>/);
  for (const a of h.match(/<a [^>]*>/g)) assert.match(a, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(h, /<script[^>]+src=/);
  assert.match(h, /Copier le lien/); assert.match(h, /data-ok="Lien copié"/); assert.match(h, /data-wsn hidden/);
  assert.match(wrShareRow({ region: 'us', slug: 'a', name: 'A', title: 'the B', lang: 'en' }), /My Forever Wrapped 2026: A, the B/);
});

test('partage site : rangée sur la page finale, Partager natif sur téléphone, « Lien copié »', () => {
  assert.match(app, /\$\{socRow\(T\)\}<\/div>/);
  assert.match(app, /const nativeShare = \(\) => !!navigator\.share && matchMedia\('\(pointer:coarse\)'\)\.matches;/);
  assert.ok(app.includes(', text: shareTxt(), url: shareUrl() });'));
  assert.match(app, /sp\.textContent = L\(\)\.copied;/);
  assert.match(app, /shareTxt: 'Mon Forever Wrapped 2026 : \{n\}, \{t\}'/);
  const row = app.slice(app.indexOf('function socRow('), app.indexOf('\n  }', app.indexOf('function socRow(')));
  assert.match(row, /target="_blank" rel="noopener noreferrer"/);
});
