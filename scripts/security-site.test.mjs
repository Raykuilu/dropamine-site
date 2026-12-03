// Revue de sécurité (03/12, avant les tests d'un ami hacker du user) : ce qui vient du serveur ou de l'adresse n'entre
// jamais brut dans la page ; liens externes en noopener ; aucune route d'admin ni secret dans le JS public ; recherche bornée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'site', 'app.js'), 'utf8');
const html = readFileSync(join(root, 'site', 'index.html'), 'utf8');
const chrome = readFileSync(join(root, 'scripts', 'site-chrome.mjs'), 'utf8');

test('sécurité : erreurs du serveur échappées ou traduites, jamais brutes', () => {
  assert.match(app, /t\('scErr', \{ e: esc\(j\.error \|\| r\.status\) \}\)/);
  assert.match(app, /t\(I18N\['runErr\.' \+ j\.error\] \? 'runErr\.' \+ j\.error : 'runErr\.x'\)/);
  assert.doesNotMatch(app, /t\('runErr\.' \+ \(j\.error/);
});

test('sécurité : chaque lien target=_blank a rel=noopener', () => {
  for (const src of [app, html, chrome]) for (const m of src.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="noopener/, m[0]);
});

test('sécurité : recherche de l\'en-tête bornée à 40 caractères (site et pages statiques)', () => {
  assert.match(html, /<input id="q" type="search" autocomplete="off" maxlength="40"/);
  assert.match(chrome, /<input id="q" type="search" autocomplete="off" maxlength="40"/);
});

test('sécurité : aucun secret ni adresse d\'API changeable hors localhost dans le JS public', () => {
  for (const src of [app, readFileSync(join(root, 'site', 'share.js'), 'utf8'), readFileSync(join(root, 'site', 'sw.js'), 'utf8')]) {
    assert.doesNotMatch(src, /CLIENT_SECRET|SESSION_SECRET|BNET_CLIENT|sk_live|-----BEGIN/);
  }
  assert.match(app, /const API = \(location\.hostname === 'localhost' &&/);
});

test('limite par adresse (429) : dite clairement, jamais réessayée en boucle ; liste d\'attente : 200 pages au plus', () => {
  assert.match(app, /const limited = \(\) => Date\.now\(\) - HS_429 < 90e3;/);
  assert.match(app, /Promise\.reject\(\(r\.status === 429 && \(HS_429 = Date\.now\(\)\), r\.status\)\)/);
  assert.match(app, /typeof err === 'number' && err < 500\) \? Promise\.reject\(err\)/);
  assert.match(app, /const failed = [^\n]*t\(limited\(\) \? 'limT' : 'failedT'\)/);
  assert.match(app, /const oops = [^\n]*t\(limited\(\) \? 'limT'/);
  assert.match(app, /lim: \['Too many requests from your connection\. Try again in a minute\.', 'Trop de requêtes depuis ta connexion\. Réessaie dans une minute\.'\]/);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) { const ui = JSON.parse(readFileSync(join(root, 'site', 'data', 'i18n', l + '.json'), 'utf8')).ui; assert.ok(ui.lim && ui.limT, l); }
  assert.match(app, /&pg=\$\{Math\.min\(PEND_MAX, pg\)\}/);
  assert.match(app, /pagerNav\('rank', Math\.min\(PEND_MAX, j\.page\), Math\.min\(PEND_MAX, j\.pages\), j\.total\)/);
});
