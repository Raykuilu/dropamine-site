// Classement DPS (16/12) : admins seulement (menu et page), données d'exemple marquées, liens croisés avec le Codex
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const mod = app.slice(app.indexOf('const Dps = (() => {'), app.indexOf('const GWAIT = new Set()'));

test('menu : « DPS » à côté de Raids, en haut et dans la barre du bas, caché sans html.adm', () => {
  assert.match(html, /data-view="raids"[^\n]*\n\s*<button role="tab" data-view="dps"[^>]*><svg class="ti" aria-hidden="true"><use href="#i-flask"\/>/);
  assert.match(html, /data-go="raids"[^\n]*\n\s*<button data-go="dps" hidden><svg class="ti" aria-hidden="true"><use href="#i-flask"\/>/);
  assert.match(css, /html:not\(\.adm\) :is\(\.tabs \[data-view="dps"\],\.tabbar \[data-go="dps"\]\)\{display:none\}/);
  assert.match(html, /localStorage\.getItem\('dropAdm'\) === '1'\) document\.documentElement\.classList\.add\('adm'\)/, 'admins repérés dès le premier rendu');
  assert.match(app, /classList\.toggle\('adm', !!me\?\.admin\)/, '/me confirme ou retire');
});

test('ids des icônes uniques (i-dps est l’icône du rôle LFG)', () => {
  const ids = [...html.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
});

test('page : admins seulement, sinon accueil ; attend /me avant de décider', () => {
  assert.match(app, /VIEWS\.push\('dps'\)/);
  assert.match(mod, /if \(!Bnet\.ready\?\.\(\)\) \{[^\n]*waitBox\('dps'\)/);
  assert.match(mod, /if \(!Bnet\.admin\?\.\(\)\) return home\(\);/);
});

test('données d’exemple marquées comme telles, aucun nom de joueur', () => {
  assert.match(mod, /<span class="dp-mk">\$\{t\('dpEx'\)\}<\/span>/);
  assert.match(mod, /\$\{t\('dpFootEx'\)\}/);
  assert.doesNotMatch(mod, /fetch\(|\/hs\/dps/, 'pas encore branché sur /hs/dps');
});

test('animation : prefers-reduced-motion respecté, arrêtée hors de la page', () => {
  assert.match(mod, /const s = \(now - t0\) \/ 1e3, p = reduce \? 1 :/);
  assert.match(mod, /raf = 0; if \(state\.view !== 'dps' \|\| document\.hidden/);
  assert.match(mod, /IntersectionObserver/);
});

test('liens croisés : classe → Codex (chapitre Classes), Codex → classement de la classe (admins)', () => {
  assert.match(mod, /href="\?p=stats#cx-classes" data-dpcx=/);
  assert.match(app, /const cxDpsLink = id => Bnet\.admin\?\.\(\) && CLASS_ICON\[id\] \? `<a class="cx-dps" href="\?p=dps&cl=\$\{id\}" data-dpgo=/);
  assert.match(app, /cls\.map\(\(\[id, n\]\) => cxRow\(cxCls\(id\), cxDpsLink\(id\),/);
  assert.match(app, /if \(state\.view === 'dps' && state\.dcl\) q\.set\('cl', state\.dcl\);/);
});
